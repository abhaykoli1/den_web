import { useMemo, useState } from 'react'
import { Crown, Pencil, Printer, Repeat, StickyNote, Trash2 } from 'lucide-react'
import { useClub } from '../context/ClubContext'
import { formatCurrency, titleCase } from '../lib/format'
import { Badge, Btn, Card, ConfirmModal, EmptyState, Field, Modal, StatCard, TextInput } from './ui'
import MemberPicker from './MemberPicker'
import ReceiptModal, { frameReceipt, type ReceiptData } from './ReceiptModal'
import type { FrameRecord, Member, SessionPlayer, Team } from '../types'

function localDateKey(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function todayDateKey(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

function frameDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).replace(',', ' ·')
}

function framePaymentAccent(frame: FrameRecord): 'due' | 'pass' | 'wallet' | 'paid' {
  if (frame.dueAmount > 0 || frame.status === 'partial' || frame.status === 'unpaid') return 'due'
  if (frame.passFramesUsed > 0 || frame.passTableCredit > 0) return 'pass'
  if (frame.paymentMode === 'wallet' || frame.settlements.some((settlement) => (settlement.walletPart ?? 0) > 0)) {
    return 'wallet'
  }
  return 'paid'
}

function WinnerModal({ frame, onClose }: { frame: FrameRecord; onClose: () => void }) {
  const { data, mutate } = useClub()
  const members = data?.members ?? []
  const is2v2 = frame.matchMode === '2v2'
  const [winners, setWinners] = useState<string[]>(frame.winnerPlayerIds ?? [])
  const [team, setTeam] = useState<Team | null>(frame.winningTeam ?? null)
  const [players, setPlayers] = useState<SessionPlayer[]>(() => frame.players.map((player) => ({ ...player })))
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const playersChanged = players.some((player, index) => {
    const original = frame.players[index]
    return player.label !== original.label || player.type !== original.type || player.memberId !== original.memberId
  })
  const validPlayers = players.every((player) => player.label.trim().length > 0)
  const valid = validPlayers && (is2v2
    ? team !== null && (team !== frame.winningTeam || playersChanged)
    : winners.length >= 1 && winners.length < players.length &&
      (playersChanged || JSON.stringify([...winners].sort()) !== JSON.stringify([...(frame.winnerPlayerIds ?? [])].sort())))

  const save = async () => {
    setBusy(true)
    const correctedPlayers = players.map((player) => ({
      pid: player.pid ?? player.id,
      label: player.label,
      type: player.memberId ? 'member' : 'guest',
      memberId: player.memberId ?? null,
    }))
    const body = is2v2
      ? { players: correctedPlayers, winningTeam: team }
      : { players: correctedPlayers, winnerPlayerIds: winners }
    const r = await mutate(`frames/${frame.id}/winners`, {
      method: 'PATCH',
      body,
      toast: 'Winner changed · settlement recalculated',
    })
    setBusy(false)
    if (r) onClose()
  }

  const teamOf = (t: Team) => players.filter((p) => p.team === t)
  const updatePlayer = (id: string, update: Partial<SessionPlayer>) =>
    setPlayers((current) => current.map((player) => player.id === id ? { ...player, ...update } : player))
  const memberById = new Map(members.map((member) => [member.id, member]))
  const editingPlayer = players.find((player) => player.id === editingPlayerId)
  const playerEditor = editingPlayer ? (() => {
    const player = editingPlayer
    const disabledIds = new Set(players
      .filter((other) => other.id !== player.id && other.memberId)
      .map((other) => other.memberId as string))
    const selectedMember: Member | undefined = player.memberId ? memberById.get(player.memberId) : undefined
    return (
      <div className="frame-player-editor">
        <div className="frame-player-editor-head">
          <div>
            <strong>Edit player</strong>
            <span className="muted small">Change the name or link a club player.</span>
          </div>
          <Btn size="sm" variant="ghost" onClick={() => setEditingPlayerId(null)}>Done</Btn>
        </div>
        <div className="frame-player-editor-fields">
          <Field label="Choose from Players">
            <MemberPicker
              members={members}
              value={player.memberId ?? null}
              disabledIds={disabledIds}
              ariaLabel={`Choose player for ${player.label}`}
              onChange={(memberId) => {
                const member = memberId ? memberById.get(memberId) : undefined
                updatePlayer(player.id, {
                  memberId,
                  type: memberId ? 'member' : 'guest',
                  ...(member ? { label: member.name } : {}),
                })
              }}
            />
          </Field>
          <Field label="Player name" hint={selectedMember ? 'Selected player name is used.' : 'For a guest, enter or edit the name.'}>
            <TextInput
              value={player.label}
              onChange={(event) => updatePlayer(player.id, { label: event.target.value })}
              disabled={Boolean(selectedMember)}
              placeholder="Enter player name"
            />
          </Field>
        </div>
      </div>
    )
  })() : null
  const editButton = (player: SessionPlayer) => (
    <button
      type="button"
      className={`frame-player-edit-btn${editingPlayerId === player.id ? ' editing' : ''}`}
      aria-label={`Edit player ${player.label}`}
      onClick={() => setEditingPlayerId((current) => current === player.id ? null : player.id)}
    >
      <Pencil size={12} aria-hidden="true" />
      <span>{editingPlayerId === player.id ? 'Editing' : 'Edit'}</span>
    </button>
  )

  return (
    <Modal
      open
      onClose={onClose}
      title={`Change Winner · ${frame.tableName}`}
      width={420}
      footer={
        <>
          <Btn variant="ghost" style={{height:"32px"}} onClick={onClose}>Cancel</Btn>
          <Btn variant="green" style={{height:"32px"}} loading={busy} disabled={!valid} onClick={save}>Apply Correction</Btn>
        </>
      }
    >
      <p className="muted small">
        This reverses the old settlement (wallet refunded, newly-added due removed, pass frames
        restored) and re-bills the frame to the new paying side. Cash already collected is
        re-applied, not refunded.
      </p>
      {is2v2 ? (
        <>
          <div className="team-pick" style={{ marginTop: 8 }}>
            {(['A', 'B'] as Team[]).map((t) => (
              <button key={t} type="button" className={`team-btn${team === t ? ' active' : team ? ' payer' : ''}`} onClick={() => setTeam(t)}>
                <span className="team-title">Team {t}</span>
                <span className={`team-names${team && team !== t ? ' payer' : ''}`}>{teamOf(t).map((p) => p.label).join(' · ')}</span>
                <span className={`team-role ${team === t ? 'money-green' : 'money-red'}`}>{team === t ? 'Winner' : 'Pays'}</span>
              </button>
            ))}
          </div>
          <div className="winner-pick frame-player-pick">
            {players.map((player) => (
              <div className="frame-player-option" key={player.id}>
                <div className={`win-chip frame-player-roster${team && player.team !== team ? ' payer' : ''}`}>
                  <span className={team && player.team !== team ? 'money-red' : ''}>{player.label}</span>
                  <span className="muted">{`Team ${player.team ?? '—'}`}</span>
                </div>
                {editButton(player)}
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="winner-pick" style={{ marginTop: 8 }}>
          {players.map((p) => {
            const win = winners.includes(p.id)
            return (
              <div className="frame-player-option" key={p.id}>
                <button
                  type="button"
                  className={`win-chip${win ? ' win' : ' payer'}`}
                  onClick={() =>
                    setWinners((list) => (list.includes(p.id) ? list.filter((x) => x !== p.id) : [...list, p.id]))
                  }
                >
                  <span className={win ? '' : 'money-red'}>{p.label}</span>
                  <span className={win ? 'money-green' : 'money-red'}>{win ? 'Winner' : 'Pays'}</span>
                </button>
                {editButton(p)}
              </div>
            )
          })}
        </div>
      )}
      {playerEditor}
    </Modal>
  )
}

export default function FramesScreen() {
  const { data } = useClub()
  const [date, setDate] = useState(todayDateKey)
  const [winnerFrame, setWinnerFrame] = useState<FrameRecord | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<FrameRecord | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)
  const { mutate } = useClub()

  const frames = data?.frames ?? []
  const filtered = useMemo(
    () => frames.filter((f) => localDateKey(f.createdAt) === date),
    [frames, date],
  )

  const totals = useMemo(() => {
    const t = { count: filtered.length, total: 0, collected: 0, due: 0 }
    for (const f of filtered) {
      t.total += f.totalAmount || 0
      t.collected += f.paidAmount || 0
      t.due += f.dueAmount || 0
    }
    return t
  }, [filtered])

  const deleteFrame = async () => {
    if (!deleteTarget) return
    setDeleteBusy(true)
    try {
      const result = await mutate(`frames/${deleteTarget.id}`, {
        method: 'DELETE',
        toast: 'Frame deleted · settlement reversed',
      })
      if (result) setDeleteTarget(null)
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <div className="stack">
      <TextInput className="frame-date-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Filter frames by date" />


     <div className="grid-stats">
        {/* <StatCard label="Frames" value={String(totals.count)} tone="blue"  /> */}
        <StatCard label="Billed" value={String(formatCurrency(totals.total))} tone="green" sub="for selected date" />
        <StatCard label="Collected" value={String(formatCurrency(totals.collected))} tone="green" sub="paid against frame bills" />
        <StatCard label="Due left" value={String(formatCurrency(totals.due))} tone="red" sub="remaining to collect" />
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No frames billed yet" hint="Confirm a table bill to see it here." />
      ) : (
        <div className="stack-sm">
          {filtered.map((f) => (
            <Card key={f.id} className={`frame-card frame-payment-${framePaymentAccent(f)}`}>
              <div className="frame-card-heading">
                <div className="frame-card-topline">
                  <span className="pc-name">{f.tableName}</span>
                  <div className="frame-card-badges">
                    <Badge  kind="blue">{f.matchMode === '2v2' ? '2V2' : 'SOLO'}</Badge>
                    <Badge kind={f.status === 'written_off' ? 'muted' : f.status === 'paid' ? 'green' : f.status === 'partial' ? 'blue' : 'red'}>{f.status === 'written_off' ? 'WRITTEN OFF' : titleCase(f.status).toUpperCase()}</Badge>
                  </div>
                </div>
                <span className="muted small">{frameDateTime(f.startedAt)} → {frameDateTime(f.endedAt)}</span>
              </div>

              {f.notes?.trim() && (
                <div className="frame-card-note">
                  <StickyNote size={13} aria-hidden="true" />
                  <span>{f.notes}</span>
                </div>
              )}

              <div className="frame-card-amounts">
                <div className="bill-row total"><span>Frame total</span><b>{formatCurrency(f.totalAmount)}</b></div>
                <div className="bill-row"><span>Collected now</span><b className="money-red">{formatCurrency(f.paidAmount)}</b></div>
                {(f.writtenOffAmount ?? 0) > 0 && (
                  <div className="bill-row"><span>Due written off</span><b>{formatCurrency(f.writtenOffAmount ?? 0)}</b></div>
                )}
              </div>

              <div className="chip-row frame-players">
                {f.players.map((p) => {
                  const isWinner = p.isWinner ?? (
                    (f.winnerPlayerIds ?? []).includes(p.pid ?? p.id)
                    || (f.winners ?? []).includes(p.label)
                  )
                  return (
                    <span key={p.id} className={`chip${isWinner ? ' chip-win' : ' chip-payer'}${p.team ? ` team-${p.team}` : ''}`}>
                      {isWinner && <Crown size={12} aria-hidden="true" />}
                      {p.label}
                    </span>
                  )
                })}
              </div>

              <div className="frame-card-actions">
                <Btn size="sm" variant="outline" aria-label={`Print receipt for ${f.tableName}`} onClick={() => setReceipt(frameReceipt(f, data?.club.name ?? 'Club'))}>
                  <Printer size={12} /> Receipt
                </Btn>
                <Btn size="sm" variant="outline" className="frame-fix-winner" aria-label={`Fix winner for ${f.tableName}`} onClick={() => setWinnerFrame(f)}>
                  <Repeat size={11} /> Fix winner
                </Btn>
                <Btn size="sm" variant="red" className="frame-delete-action" aria-label={`Delete frame for ${f.tableName}`} onClick={() => setDeleteTarget(f)}>
                  <Trash2 size={12} /> Delete
                </Btn>
              </div>
            </Card>
          ))}
        </div>
      )}

      {winnerFrame && <WinnerModal frame={winnerFrame} onClose={() => setWinnerFrame(null)} />}
      <ConfirmModal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void deleteFrame()}
        busy={deleteBusy}
        title="Delete this frame?"
        confirmLabel="Delete frame"
        message="This removes the frame and reverses its wallet, due, pass, and winner-bonus changes. Frames with collected cash/advance or written-off dues cannot be deleted; use the appropriate correction instead."
      />
      <ReceiptModal open={!!receipt} onClose={() => setReceipt(null)} receipt={receipt} />
    </div>
  )
}
