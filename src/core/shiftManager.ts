export class ShiftManager {
  id = Date.now().toString(36)
  index = 1
  processed = 0
  streak = 0
  total = 0
  criticalMisses = 0
  ended = false
  get average() {
    return this.processed ? this.total / this.processed : 0
  }
  get key() {
    return this.id + '/' + this.index
  }
  settle(index: number, score: number, criticalMisses: number) {
    if (this.ended || index !== this.index || index !== this.processed + 1) return false
    this.processed++
    this.total += score
    this.criticalMisses += criticalMisses
    this.streak = score >= 90 && !criticalMisses ? this.streak + 1 : 0
    return true
  }
  next() {
    if (this.ended || this.index !== this.processed) return false
    this.index++
    return true
  }
}
