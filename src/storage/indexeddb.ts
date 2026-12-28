import type { GameState } from '../contracts/types'
export function lowQuota({ quota, usage }: StorageEstimate) {
  return (
    quota !== undefined && usage !== undefined && (usage >= quota * 0.85 || quota - usage < 8 * 1024 * 1024)
  )
}
export class Archive {
  private memory = new Map<string, unknown>()
  private db?: Promise<IDBDatabase>
  constructor(private warn: () => void = () => {}) {}
  async checkQuota() {
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.storage?.estimate &&
        lowQuota(await navigator.storage.estimate())
      )
        this.warn()
    } catch {
      /* Quota estimates are optional. */
    }
  }
  private async access(key: string, write: boolean, value?: unknown) {
    if (typeof indexedDB === 'undefined') throw Error('IndexedDB unavailable')
    this.db ??= new Promise((resolve, reject) => {
      const r = indexedDB.open('dock-shifts', 1)
      r.onupgradeneeded = () => r.result.createObjectStore('records')
      r.onerror = () => reject(r.error)
      r.onblocked = () => reject(Error('Archive blocked'))
      r.onsuccess = () => resolve(r.result)
    })
    const db = await this.db
    return new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction('records', write ? 'readwrite' : 'readonly'),
        store = tx.objectStore('records')
      const request = write ? store.put(value, key) : store.get(key)
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = tx.onerror = () => reject(tx.error)
    })
  }
  private async put(key: string, value: unknown) {
    const snapshot = structuredClone(value)
    this.memory.set(key, snapshot)
    try {
      await this.access(key, true, snapshot)
      if (this.memory.get(key) === snapshot) this.memory.delete(key)
    } catch {
      this.warn()
    }
  }
  private async get(key: string) {
    if (this.memory.has(key)) return structuredClone(this.memory.get(key))
    try {
      return await this.access(key, false)
    } catch {
      this.warn()
    }
  }
  save(key: string, s: GameState) {
    return this.put(key, s)
  }
  async read(key: string) {
    return (await this.get(key)) as GameState | undefined
  }
  photo(key: string, index: number, data: Blob) {
    return this.put(key + '/photo/' + index, data)
  }
  async image(key: string, index: number) {
    return (await this.get(key + '/photo/' + index)) as Blob | undefined
  }
}
