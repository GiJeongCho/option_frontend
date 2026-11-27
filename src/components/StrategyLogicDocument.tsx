import type { ReactNode } from 'react'

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = []
  const regex = /\*\*([^*]+)\*\*|`([^`]+)`/g
  let lastIndex = 0
  let key = 0
  let match: RegExpExecArray | null
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    if (match[1] !== undefined) {
      nodes.push(<strong key={key++}>{match[1]}</strong>)
    } else if (match[2] !== undefined) {
      nodes.push(<code key={key++}>{match[2]}</code>)
    }
    lastIndex = regex.lastIndex
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }
  return nodes
}

const isTableRow = (line: string): boolean =>
  line.startsWith('|') && line.endsWith('|') && line.length > 1

const isTableSeparator = (line: string): boolean =>
  isTableRow(line) &&
  line.includes('-') &&
  line.replace(/[|\-:\s]/g, '') === ''

const splitTableCells = (line: string): string[] =>
  line
    .slice(1, -1)
    .split('|')
    .map((cell) => cell.trim())

export function StrategyLogicDocument({ content }: { content: string }) {
  const lines = content.split(/\r?\n/)
  const blocks: ReactNode[] = []
  let index = 0
  let key = 0

  while (index < lines.length) {
    const line = lines[index].trim()

    // 표: 헤더 행 + 구분행(---) 이 이어지면 블록으로 묶어 렌더
    if (
      isTableRow(line) &&
      index + 1 < lines.length &&
      isTableSeparator(lines[index + 1].trim())
    ) {
      const header = splitTableCells(line)
      const alignments = splitTableCells(lines[index + 1].trim()).map(
        (cell) => {
          const right = cell.endsWith(':')
          const left = cell.startsWith(':')
          if (right && !left) return 'right'
          if (left && right) return 'center'
          return 'left'
        },
      )
      index += 2
      const rows: string[][] = []
      while (index < lines.length && isTableRow(lines[index].trim())) {
        rows.push(splitTableCells(lines[index].trim()))
        index += 1
      }
      blocks.push(
        <div className="logic-document-table-wrap" key={key++}>
          <table className="logic-document-table">
            <thead>
              <tr>
                {header.map((cell, cellIndex) => (
                  <th
                    key={cellIndex}
                    style={{ textAlign: alignments[cellIndex] ?? 'left' }}
                  >
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((cells, rowIndex) => (
                <tr key={rowIndex}>
                  {cells.map((cell, cellIndex) => (
                    <td
                      key={cellIndex}
                      style={{ textAlign: alignments[cellIndex] ?? 'left' }}
                    >
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }

    if (!line) {
      blocks.push(<div className="logic-document-space" key={key++} />)
      index += 1
      continue
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/)
    if (heading) {
      const headingNodes = renderInline(heading[2])
      blocks.push(
        heading[1].length <= 2 ? (
          <h3 key={key++}>{headingNodes}</h3>
        ) : (
          <h4 key={key++}>{headingNodes}</h4>
        ),
      )
      index += 1
      continue
    }

    if (line.startsWith('> ')) {
      blocks.push(
        <blockquote key={key++}>{renderInline(line.slice(2))}</blockquote>,
      )
      index += 1
      continue
    }

    const ordered = line.match(/^(\d+)\.\s+(.+)$/)
    if (ordered) {
      blocks.push(
        <p className="logic-document-list-item" key={key++}>
          <b>{ordered[1]}.</b>
          <span>{renderInline(ordered[2])}</span>
        </p>,
      )
      index += 1
      continue
    }

    if (line.startsWith('- ')) {
      blocks.push(
        <p className="logic-document-list-item" key={key++}>
          <b>•</b>
          <span>{renderInline(line.slice(2))}</span>
        </p>,
      )
      index += 1
      continue
    }

    blocks.push(<p key={key++}>{renderInline(line)}</p>)
    index += 1
  }

  return <div className="strategy-logic-document">{blocks}</div>
}

