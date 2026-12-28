/// <reference types="vite/client" />
import { it, expect } from 'vitest'
import { messages } from '../src/ui/i18n'
import { stages } from '../src/contracts/types'
import { views } from '../src/controls/navigation'
import { scenario } from '../src/scenarios/scenarios'
it('has matching dictionaries and all workflow and navigation labels', () => {
  const en = Object.keys(messages.en).sort()
  expect(Object.keys(messages['zh-TW']).sort()).toEqual(en)
  for (const k of [...stages, ...Object.keys(views), ...en]) {
    expect(messages.en[k]).toBeTruthy()
    expect(messages['zh-TW'][k]).toBeTruthy()
  }
  for (const id of ['G01', 'G02'] as const) expect(scenario(id).name['zh-TW']).toBeTruthy()
})
it('checks authored text for forbidden punctuation, common simplified forms and corporate attribution', () => {
  const files = import.meta.glob(
    [
      '../src/**/*.ts',
      '../src/**/*.css',
      '../index.html',
      '../PROJECT_NOTES.md',
      './*.test.ts',
      './*.spec.mjs',
    ],
    { query: '?raw', import: 'default', eager: true },
  )
  const forbidden =
    /[\u2013\u2014\u8d27\u67dc\u6e7f\u7b7e\u8bc1\u635f\u7b14\u5904\u5f00\u5173\u95e8\u9501\u6761\u5f55\u8bbe\u68c0\u9a8c\u6570\u8d28\u5f02\u8f7d\u786e\u89c6\u706f\u70b9\u7ebf\u7535\u5e94\u56fe\u7ec6\u53d1\u6d4b\u5b9e\u7b80\u4f53\u8bed\u4e1a\u8bf7\u8fd9\u89c2\u8fdb\u8bb0\u79ef\u673a\u7ec4]|\b(?:Inc\.|Ltd\.|Corp\.|LLC)\b|\u6709\u9650\u516c\u53f8/u
  for (const [path, text] of Object.entries(files)) expect(text, path).not.toMatch(forbidden)
})
