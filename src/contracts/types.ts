import type { Incident } from '../core/incidentGenerator'
import type { Receipt } from '../core/incidentRules'
export type EntityId = string
export type ScenarioId = 'G01' | 'G02'
export const stages = [
  'arrival_exterior',
  'seal_and_doors',
  'initial_interior',
  'forklift_unloading',
  'tally_and_inspection',
  'pod_and_debrief',
] as const
export type WorkflowStage = (typeof stages)[number]
export type QualityLevel = 'low' | 'medium' | 'high'
export interface QualityProfile {
  dpr: number
  shadowMapSize: number
  particleRatio: number
}
export type Language = 'zh-TW' | 'en'
export type XYZ = [number, number, number]
export interface PalletState {
  id: EntityId
  origin: XYZ
  slot: XYZ
  wet: boolean
  unloaded: boolean
}
export interface EvidenceTarget {
  id: string
  stages: WorkflowStage[]
  min: number
  max: number
  angle: number
  weight: number
  category: 'exterior' | 'interior'
}
export interface CapturedPhoto {
  timestamp: number
  stage: WorkflowStage
  hits: string[]
  delta: number
  grade: 'A' | 'B' | 'C'
}
export interface IrreversibleEvent {
  id: string
  stage: WorkflowStage
  sequence: number
}
export interface PodDecision {
  record?: Receipt
  eir?: Receipt
  type: 'clean' | 'qualified'
  note?: string
  wet?: boolean
}
export interface ClaimsReadinessReport {
  criticalMisses?: number
  score: number
  breakdown: Record<string, number>
  feedback: Record<Language, string[]>
  events: IrreversibleEvent[]
}
export interface CollisionProxy {
  min: XYZ
  max: XYZ
}
export interface ScenarioConfig {
  id: ScenarioId
  name: Record<Language, string>
  dimensions: XYZ
  number: string
  seal: string
  pallets: PalletState[]
  targets: EvidenceTarget[]
}
export type Motion = 'cut' | 'unlock' | 'open' | 'unload'
export interface GameState {
  incident?: Incident
  scenario: ScenarioId
  stage: WorkflowStage
  pallets: PalletState[]
  photos: CapturedPhoto[]
  events: IrreversibleEvent[]
  tally: string[]
  language: Language
  quality: QualityLevel
  flashlight: boolean
  pending?: Motion
  pod?: PodDecision
  report?: ClaimsReadinessReport
}
export type CameraPresetId = 'S01' | 'S02' | 'S03' | 'S04' | 'S05' | 'S06'
