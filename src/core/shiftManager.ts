export class ShiftManager {
  id =
    globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
  index = 1
  processed = 0
  streak = 0
  total = 0
  officialProcessed = 0
  officialTotal = 0
  bestStreak = 0
  validEvidence = 0
  misses = { seal: 0, stowage: 0, tally: 0, receipts: 0 }
  criticalMisses = 0
  ended = false
  get average() {
    return this.officialProcessed ? this.officialTotal / this.officialProcessed : 0
  }
  get key() {
    return this.id + '/' + this.index
  }
  settle(index: number, score: number, criticalMisses: number, tutorial = false) {
    if (this.ended || index !== this.index || index !== this.processed + 1) return false
    this.processed++
    this.total += score
    this.criticalMisses += criticalMisses
    if (tutorial) return true
    this.officialProcessed++
    this.officialTotal += score
    this.streak = score >= 90 && !criticalMisses ? this.streak + 1 : 0
    this.bestStreak = Math.max(this.bestStreak, this.streak)
    return true
  }
  next() {
    if (this.ended || this.index !== this.processed) return false
    this.index++
    return true
  }
}
