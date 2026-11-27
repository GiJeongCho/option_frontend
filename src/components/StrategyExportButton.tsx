import { useState } from 'react'
import { downloadStrategyExcel } from '../api'

export function StrategyExportButton({ strategies, year, start, end }: { strategies: string[]; year?: string; start?: string; end?: string }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  async function download() {
    setLoading(true); setError('')
    try { await downloadStrategyExcel(strategies, start, end, year) }
    catch (reason) { setError(reason instanceof Error ? reason.message : '다운로드에 실패했습니다.') }
    finally { setLoading(false) }
  }
  return <div className="research-export"><button type="button" className="research-button primary" disabled={loading || strategies.length === 0} onClick={() => void download()}>{loading ? '엑셀 생성 중…' : '엑셀 다운로드'} <span aria-hidden="true">↓</span></button>{error && <span role="alert">{error}</span>}</div>
}
