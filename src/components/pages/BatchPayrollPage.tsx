/**
 * BatchPayrollPage — upload a CSV of recipients and fan out USDC sends.
 * CSV format: name, address, amount (header row optional)
 * All sends use the connected wallet (wagmi / passkey / Circle UCW).
 */
import { useState, useRef, useMemo } from 'react'
import {
  Upload, X, Check, AlertCircle, ArrowRight,
  Download, Play, CheckCircle2, XCircle, Clock,
} from 'lucide-react'
import { toast } from 'sonner'
import { useWriteContract, useAccount, useSwitchChain } from 'wagmi'
import { erc20Abi, isAddress } from 'viem'
import { useAppStore } from '../../store/appStore'
import { getUsdc } from '@/onchain-facts'
import { parseAmount } from '@/onchain-money'
import { sendFromPasskeyWallet } from '../CirclePasskeyLogin'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import { LocalWorth } from '../ui/LocalWorth'
import { getClientKey } from '../../lib/circle-session'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { PageShell, HeroButton, cardStyle, fieldStyle } from '../ui/PageShell'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { addPayee, useBizBooks } from '../../lib/biz-books'
import { walletOpts } from '../../lib/business-wallet'
import { attemptIsOpen, callCustomer, newAttemptId } from '../../lib/proxim-customer'
import { PinInput, PIN_LENGTH } from '../cards/PinInput'
import { SendingScreen } from '../ui/SendingScreen'

// ── Design tokens ────────────────────────────────────────────────────────────
const F     = "'DM Sans', -apple-system, sans-serif"
const SURF  = 'var(--nan-surface)'
const SURF2 = 'var(--nan-surface2)'
const BDR   = 'var(--nan-bdr)'
const BLUE  = 'var(--nan-blue)'
const TEXT  = 'var(--nan-text)'
const T2    = 'var(--nan-text2)'
const T3    = 'var(--nan-text3)'
const GREEN = 'var(--nan-green)'
const RED   = 'var(--nan-red)'
const AMBER = '#F59E0B'
const ARC   = 5042

interface PayrollRow {
  id: string
  name: string
  address: string
  amount: string
  status: 'pending' | 'sending' | 'done' | 'failed'
  error?: string
  txHash?: string
}

function uid() { return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` }

function parseCSV(text: string): PayrollRow[] {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
  const rows: PayrollRow[] = []
  for (const line of lines) {
    // Support comma and tab delimiters
    const parts = line.includes('\t') ? line.split('\t') : line.split(',')
    const [a, b, c] = parts.map(p => p.trim().replace(/^["']|["']$/g, ''))
    // Skip header row
    if (!a || a.toLowerCase() === 'name' || a.toLowerCase() === 'address') continue
    // Detect column order: address first vs name first
    const isAddrFirst = isAddress(a)
    const name    = isAddrFirst ? (b ?? '') : a
    const address = isAddrFirst ? a : b
    const amount  = isAddrFirst ? (c ?? '') : (c ?? b ?? '')
    if (!address) continue
    rows.push({ id: uid(), name: name || address, address, amount: amount || '', status: 'pending' })
  }
  return rows
}

function downloadTemplate() {
  const csv = 'name,address,amount\nAlice,0xRecipientAddress1,100\nBob,0xRecipientAddress2,50.50\n'
  const blob = new Blob([csv], { type: 'text/csv' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'payroll_template.csv'; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

function Spin({ size = 14, color = BLUE }: { size?: number; color?: string }) {
  return <div style={{ width: size, height: size, border: `2px solid rgba(255,255,255,0.15)`, borderTopColor: color, borderRadius: '50%', animation: 'nan-spin 0.7s linear infinite', flexShrink: 0 }} />
}

// ── Main component ────────────────────────────────────────────────────────────
export function BatchPayrollPage() {
  const theme = useNanTheme()
  const goBack = useGoBack('payroll')
  const card = cardStyle(theme)
  const { address: wagmiAddress, chainId } = useAccount()
  const { switchChain } = useSwitchChain()
  const { auth, addActivity } = useAppStore()
  const circleAddress = auth?.circleWalletAddress as `0x${string}` | undefined
  const address = wagmiAddress ?? circleAddress
  const isPasskeyUser = !!auth?.isPasskeyUser
  const isCircleUser  = !wagmiAddress && !!auth?.userToken
  // While the business workspace is open, payroll is paid from the business account with its PIN, not from the wallet.
  const { proxAddr, business, wallet: bizWallet } = useBusinessMode()
  const [pin, setPin] = useState('')
  const attempts = useRef(new Map<string, string>())
  const isWrongChain  = !business && !!wagmiAddress && chainId !== undefined && chainId !== ARC

  const usdcFact = getUsdc(ARC)
  const circleTx = useCircleTransaction()
  const { writeContract } = useWriteContract()

  const { payees } = useBizBooks()
  const [rows,       setRows]       = useState<PayrollRow[]>([])
  const [running,    setRunning]    = useState(false)
  const [done,       setDone]       = useState(false)
  const [dragOver,   setDragOver]   = useState(false)
  const [manualName,    setManualName]    = useState('')
  const [manualAddress, setManualAddress] = useState('')
  const [manualAmount,  setManualAmount]  = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const validRows    = useMemo(() => rows.filter(r => isAddress(r.address) && parseFloat(r.amount) > 0), [rows])
  const invalidRows  = useMemo(() => rows.filter(r => !isAddress(r.address) || !(parseFloat(r.amount) > 0)), [rows])
  const totalAmount  = useMemo(() => validRows.reduce((s, r) => s + parseFloat(r.amount), 0), [validRows])
  const doneCount    = rows.filter(r => r.status === 'done').length
  const failedCount  = rows.filter(r => r.status === 'failed').length

  const handleFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = e => {
      const parsed = parseCSV(e.target?.result as string)
      if (parsed.length === 0) { toast.error('No valid rows found in file'); return }
      setRows(parsed); setDone(false)
      toast.success(`Loaded ${parsed.length} rows`)
    }
    reader.readAsText(file)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDragOver(false)
    const file = e.dataTransfer.files[0]
    if (file) handleFile(file)
  }

  const addManual = () => {
    if (!isAddress(manualAddress)) { toast.error('Invalid wallet address'); return }
    const amt = parseFloat(manualAmount)
    if (!amt || amt <= 0) { toast.error('Enter a valid amount'); return }
    setRows(r => [...r, { id: uid(), name: manualName || manualAddress, address: manualAddress, amount: manualAmount, status: 'pending' }])
    setManualName(''); setManualAddress(''); setManualAmount('')
  }

  const removeRow = (id: string) => setRows(r => r.filter(x => x.id !== id))

  const updateRow = (id: string, patch: Partial<PayrollRow>) =>
    setRows(r => r.map(x => x.id === id ? { ...x, ...patch } : x))

  // ── Execute one row ───────────────────────────────────────────────────────
  const sendOne = async (row: PayrollRow): Promise<'done' | 'failed'> => {
    if (business && bizWallet) {
      // The business wallet: Circle asks for the person's PIN for each payment, and EURC-free payroll is paid in USDC.
      updateRow(row.id, { status: 'sending' })
      const txHash = await circleTx.sendTransfer({ destinationAddress: row.address, amount: row.amount, tokenAddress: usdcFact?.address, ...walletOpts(bizWallet) })
      if (!txHash) { updateRow(row.id, { status: 'failed', error: String(circleTx.getLastError?.() || 'Payment was not completed').slice(0, 80) }); return 'failed' }
      updateRow(row.id, { status: 'done', txHash })
      return 'done'
    }
    if (business) {
      // One attempt id per person in this batch: a retried tap can never pay the same person twice.
      const attempt = attempts.current.get(row.id) ?? newAttemptId()
      attempts.current.set(row.id, attempt)
      updateRow(row.id, { status: 'sending' })
      try {
        await callCustomer(proxAddr, 'net-withdraw', { chain: 'Arc', destinationAddress: row.address, amountUsdc: Number(row.amount), pin, attemptId: attempt, accountKind: 'business' })
        updateRow(row.id, { status: 'done' })
        return 'done'
      } catch (err) {
        // A reply from the server means nothing moved, so the next try gets a new reference. No reply keeps it.
        if (!attemptIsOpen(err)) attempts.current.delete(row.id)
        updateRow(row.id, { status: 'failed', error: (err instanceof Error ? err.message : 'Payment failed').slice(0, 80) })
        return 'failed'
      }
    }
    if (!usdcFact || !address) return 'failed'
    updateRow(row.id, { status: 'sending' })
    const raw = parseAmount(ARC, row.amount).raw

    try {
      if (isPasskeyUser) {
        const clientKey = getClientKey() ?? ''
        const txHash = await sendFromPasskeyWallet({ clientKey, to: row.address as `0x${string}`, amount: raw })
        updateRow(row.id, { status: 'done', txHash: txHash ?? 'passkey-tx' })
        addActivity({ type: 'sent', description: `Payroll: ${row.name}`, amount: parseFloat(row.amount), sign: '-', status: 'confirmed', counterparty: row.address, txHash: txHash ?? 'passkey-tx' })
        return 'done'
      }

      if (isCircleUser && auth?.walletId) {
        const txHash = await circleTx.executeContract({
          contractAddress: usdcFact.address,
          abiFunctionSignature: 'transfer(address,uint256)',
          abiParameters: [row.address, raw.toString()],
        })
        // No hash back means the payment was cancelled, declined or failed: never count it as paid.
        if (!txHash) {
          const why = circleTx.getLastError?.() || 'Payment was not completed'
          updateRow(row.id, { status: 'failed', error: String(why).slice(0, 80) })
          return 'failed'
        }
        updateRow(row.id, { status: 'done', txHash })
        addActivity({ type: 'sent', description: `Payroll: ${row.name}`, amount: parseFloat(row.amount), sign: '-', status: 'confirmed', counterparty: row.address, txHash })
        return 'done'
      }

      // Wagmi path — sequential per row (one tx at a time)
      await new Promise<void>((resolve, reject) => {
        writeContract(
          { address: usdcFact.address as `0x${string}`, abi: erc20Abi, functionName: 'transfer', args: [row.address as `0x${string}`, raw], chainId: ARC },
          {
            onSuccess: (txHash) => {
              updateRow(row.id, { status: 'done', txHash })
              addActivity({ type: 'sent', description: `Payroll: ${row.name}`, amount: parseFloat(row.amount), sign: '-', status: 'confirmed', counterparty: row.address, txHash })
              resolve()
            },
            onError: (err) => reject(err instanceof Error ? err : new Error((err as { message?: string })?.message ?? 'Transaction failed')),
          }
        )
      })
      return 'done'
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Transaction failed'
      updateRow(row.id, { status: 'failed', error: msg.slice(0, 80) })
      return 'failed'
    }
  }

  // Rows still to pay. Anyone already paid in this batch is never sent to again.
  const remainingRows = validRows.filter(r => r.status !== 'done')
  const remainingTotal = remainingRows.reduce((sum, r) => sum + parseFloat(r.amount), 0)

  const runPayroll = async () => {
    if (!(business ? proxAddr : address)) { toast.error('Connect your wallet first'); return }
    if (business && !bizWallet && pin.length < PIN_LENGTH) { toast.error('Enter your business account PIN'); return }
    if (isWrongChain) { switchChain({ chainId: ARC }); return }
    if (remainingRows.length === 0) { toast.error('Everyone in this batch has been paid'); return }
    const toSend = remainingRows
    setRunning(true)
    setRows(r => r.map(x => x.status === 'done' ? x : { ...x, status: 'pending' as const, error: undefined, txHash: undefined }))
    let sent = 0
    for (const row of toSend) {
      if (await sendOne(row) === 'done') sent++
    }
    setRunning(false)
    setPin('')
    setDone(true)
    if (sent === toSend.length) toast.success(`Payroll complete: ${sent} sent`)
    else toast.error(`${sent} sent, ${toSend.length - sent} failed. Nobody is paid twice if you retry.`)
  }

  const inputBase: React.CSSProperties = { ...fieldStyle(theme), flex: 1 }

  return (
    <>
    {running && <SendingScreen title="Paying" detail={`${doneCount + failedCount} of ${rows.length} paid`} percent={rows.length ? ((doneCount + failedCount) / rows.length) * 100 : 0} />}
    <PageShell
      title="Batch Payroll"
      subtitle={business ? 'Pay many people from your business account' : 'Send USDC to multiple addresses at once'}
      onBack={goBack}
      action={<HeroButton onClick={downloadTemplate}><Download size={15} /> Template</HeroButton>}
    >

      {/* Wrong chain */}
      {isWrongChain && (
        <div style={{ background: 'rgba(18,89,245,0.06)', border: `1px solid rgba(18,89,245,0.12)`, borderRadius: 12, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <AlertCircle size={14} color={BLUE} />
          <span style={{ fontSize: 12, color: TEXT, flex: 1 }}>Switch to Arc to send payments.</span>
          <button onClick={() => switchChain({ chainId: ARC })} style={{ fontSize: 12, fontWeight: 600, color: '#fff', background: BLUE, border: 'none', borderRadius: 8, padding: '5px 12px', cursor: 'pointer', fontFamily: F }}>Switch</button>
        </div>
      )}

      {/* Not connected */}
      {!address && (
        <div style={{ ...card, padding: '10px 14px', display: 'flex', gap: 8, marginBottom: 14 }}>
          <AlertCircle size={14} color={T2} style={{ flexShrink: 0, marginTop: 1 }} />
          <span style={{ fontSize: 12, color: T2 }}>Connect your wallet to send payments.</span>
        </div>
      )}

      {/* CSV upload zone */}
      {rows.length === 0 && (
        <div
          onDrop={handleDrop}
          onDragOver={e => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onClick={() => fileRef.current?.click()}
          style={{
            border: `1.5px dashed ${dragOver ? BLUE : 'rgba(18,89,245,0.35)'}`,
            borderRadius: 20, padding: '32px 24px', textAlign: 'center',
            background: dragOver ? 'rgba(18,89,245,0.08)' : SURF,
            cursor: 'pointer', marginBottom: 16, transition: 'all 0.15s',
          }}
        >
          <div style={{ width: 56, height: 56, borderRadius: 28, background: 'rgba(18,89,245,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}><Upload size={24} color={BLUE} /></div>
          <div style={{ fontSize: 16, fontWeight: 600, color: TEXT, marginBottom: 6 }}>Upload a CSV file</div>
          <div style={{ fontSize: 13, color: T2 }}>Tap to choose a file · columns: name, address, amount</div>
          <input ref={fileRef} type="file" accept=".csv,.txt" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f) }} />
        </div>
      )}

      {/* Manual add row */}
      <div style={{ ...card, padding: 18, marginBottom: 16 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: TEXT, marginBottom: 12 }}>Add a recipient</div>
        {business && payees.length > 0 && (
          <div role="group" aria-label="Saved payees" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 10, marginBottom: 2 }}>
            {payees.map(p => (
              <button key={p.id} onClick={() => { setManualName(p.name); setManualAddress(p.address) }} style={{ flexShrink: 0, height: 34, padding: '0 14px', borderRadius: 17, border: `1px solid ${BDR}`, background: 'transparent', color: TEXT, fontSize: 13, fontWeight: 500, fontFamily: F, cursor: 'pointer' }}>{p.name}</button>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <input value={manualName} onChange={e => setManualName(e.target.value)} placeholder="Name" aria-label="Recipient name" style={inputBase} />
          <input value={manualAddress} onChange={e => setManualAddress(e.target.value)} placeholder="0x wallet address" aria-label="Wallet address" style={{ ...inputBase, fontFamily: 'var(--nan-mono)', fontSize: 13 }} />
          <div style={{ display: 'flex', gap: 10 }}>
            <input type="number" inputMode="decimal" value={manualAmount} onChange={e => setManualAmount(e.target.value)} placeholder="Amount in USDC" aria-label="Amount in USDC" style={inputBase} />
            <button onClick={addManual} style={{ minHeight: 50, padding: '0 20px', background: BLUE, color: '#fff', border: 'none', borderRadius: 25, fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: F, display: 'flex', alignItems: 'center', gap: 6, boxShadow: '0 8px 20px rgba(18,89,245,0.28)' }}>
              <Check size={16} /> Add
            </button>
          </div>
          {business && isAddress(manualAddress) && manualName.trim() && !payees.some(p => p.address.toLowerCase() === manualAddress.toLowerCase()) && (
            <button onClick={() => { try { addPayee(manualName, manualAddress); toast.success('Saved for next time') } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save') } }} style={{ alignSelf: 'flex-start', border: 'none', background: 'none', padding: 0, color: BLUE, fontSize: 13, fontWeight: 500, fontFamily: F, cursor: 'pointer' }}>Save {manualName.trim()} as a payee</button>
          )}
        </div>
      </div>

      {/* Row list */}
      {rows.length > 0 && (
        <>
          {/* Summary bar */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 14 }}>
            {[
              { label: 'Recipients', value: validRows.length },
              { label: 'Invalid rows', value: invalidRows.length, highlight: invalidRows.length > 0 ? AMBER : undefined },
              { label: 'Total USDC', value: totalAmount.toFixed(2) },
            ].map(s => (
              <div key={s.label} style={{ ...card, padding: '14px 14px' }}>
                <div style={{ fontSize: 20, fontWeight: 600, color: s.highlight ?? TEXT, fontVariantNumeric: 'tabular-nums' }}>{s.value}</div>
                <div style={{ fontSize: 12, color: T2, marginTop: 2 }}>{s.label}</div>
              </div>
            ))}
          </div>

          {totalAmount > 0 && (
            <div style={{ margin: '-6px 2px 12px', textAlign: 'right' }}>
              <LocalWorth amount={totalAmount} /> <span style={{ fontSize: 11.5, color: T3 }}>at the live rate</span>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
            {rows.map(row => {
              const valid = isAddress(row.address) && parseFloat(row.amount) > 0
              return (
                <div key={row.id} style={{ ...card, border: valid ? card.border : '1px solid rgba(245,158,11,0.45)', padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
                  {/* Status icon */}
                  <div style={{ width: 22, height: 22, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {row.status === 'pending'  && <Clock size={14} color={T3} />}
                    {row.status === 'sending'  && <Spin size={14} color={BLUE} />}
                    {row.status === 'done'     && <CheckCircle2 size={14} color={GREEN} />}
                    {row.status === 'failed'   && <XCircle size={14} color={RED} />}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 600, color: TEXT }}>{row.name}</div>
                    <div style={{ fontSize: 11, color: T3, fontFamily: 'var(--nan-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {row.address || <span style={{ color: RED }}>missing address</span>}
                    </div>
                    {row.error && <div style={{ fontSize: 11, color: RED, marginTop: 2 }}>{row.error}</div>}
                    {row.txHash && (
                      <a href={`https://explorer.arc.io/tx/${row.txHash}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: BLUE, textDecoration: 'none', fontWeight: 600 }}>
                        View tx →
                      </a>
                    )}
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: 16, fontWeight: 600, color: valid ? TEXT : AMBER, fontVariantNumeric: 'tabular-nums' }}>{row.amount || '-'}</div>
                    <div style={{ fontSize: 12, color: T2 }}>USDC</div>
                  </div>
                  {!running && (
                    <button onClick={() => removeRow(row.id)} style={{ width: 28, height: 28, background: SURF2, border: `1px solid ${BDR}`, borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
                      <X size={12} color={T2} />
                    </button>
                  )}
                </div>
              )
            })}
          </div>

          {/* Done banner */}
          {done && (
            <div style={{ background: 'rgba(16,185,129,0.08)', border: `1px solid rgba(16,185,129,0.25)`, borderRadius: 14, padding: '16px 18px', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 12 }}>
              <CheckCircle2 size={22} color={GREEN} />
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: TEXT }}>Payroll complete</div>
                <div style={{ fontSize: 12, color: T2 }}>
                  {doneCount} sent{failedCount > 0 ? `, ${failedCount} failed` : ''}
                </div>
              </div>
            </div>
          )}

          {business && bizWallet && remainingRows.length > 0 && (
            <div style={{ ...card, padding: '14px 16px', marginBottom: 14 }}>
              <div style={{ fontSize: 13, color: T2, lineHeight: 1.45 }}>From your business wallet. Your PIN is asked each time.</div>
            </div>
          )}

          {/* Business: paid from the business account, approved with its PIN */}
          {business && !bizWallet && remainingRows.length > 0 && (
            <div style={{ ...card, padding: '14px 16px', marginBottom: 14 }}>
              <div style={{ fontSize: 13, color: T2, marginBottom: 10, lineHeight: 1.45 }}>From your business account. Minimum 0.50 USDC.</div>
              <PinInput value={pin} onChange={setPin} label="Business account PIN" />
            </div>
          )}

          {/* Action row */}
          <div style={{ display: 'flex', gap: 8 }}>
            {!running && (
              <button onClick={() => { setRows([]); setDone(false) }} style={{ flex: 1, height: 50, background: SURF, color: TEXT, border: 'none', boxShadow: '0 1px 2px rgba(16,24,40,0.06), 0 6px 20px rgba(16,24,40,0.04)', borderRadius: 25, fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
                {done ? 'New batch' : 'Clear all'}
              </button>
            )}
            {done && failedCount > 0 && (
              <button onClick={() => { setRows(r => r.map(x => x.status === 'failed' ? { ...x, status: 'pending', error: undefined } : x)); setDone(false) }} style={{ flex: 1, height: 50, background: SURF, border: `1px solid ${BDR}`, borderRadius: 26, fontSize: 15, fontWeight: 600, color: T2, cursor: 'pointer', fontFamily: F }}>
                Retry failed
              </button>
            )}
            <button
              onClick={() => { void runPayroll() }}
              disabled={running || remainingRows.length === 0 || !(business ? proxAddr : address) || (business && !bizWallet && pin.length < PIN_LENGTH)}
              style={{ flex: 2, height: 52, background: running ? SURF2 : BLUE, color: running ? T2 : '#fff', border: `1px solid ${running ? BDR : BLUE}`, borderRadius: 26, fontSize: 15, fontWeight: 600, cursor: running || !address ? 'not-allowed' : 'pointer', fontFamily: F, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, opacity: !address ? 0.5 : 1 }}
            >
              {running
                ? <><Spin size={15} /> Sending {doneCount + failedCount}/{validRows.length}…</>
                : remainingRows.length === 0
                  ? <><CheckCircle2 size={15} /> All payments sent</>
                  : done
                    ? <><ArrowRight size={15} /> Retry {remainingRows.length} unpaid · {remainingTotal.toFixed(2)} USDC</>
                    : <><Play size={15} /> Send {remainingRows.length} payments · {remainingTotal.toFixed(2)} USDC</>
              }
            </button>
          </div>
        </>
      )}
    </PageShell>
    </>
  )
}
