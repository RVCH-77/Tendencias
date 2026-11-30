import { useEffect, useId, useState } from 'react'
import { searchArticles } from '../lib/wikipedia.js'

// Caja de búsqueda de artículos de Wikipedia con sugerencias.
export default function ArticleSearch({ project, onPick, placeholder = 'Busca un tema: GTA VI, Bad Bunny…', disabled }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)
  const listId = useId()

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([])
      return
    }
    const ctrl = new AbortController()
    const t = setTimeout(() => {
      searchArticles(project, query, ctrl.signal)
        .then((r) => {
          setResults(r)
          setActive(0)
        })
        .catch(() => {})
    }, 250)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [query, project])

  const pick = (title) => {
    onPick(title)
    setQuery('')
    setResults([])
    setOpen(false)
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(a + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter' && results[active]) {
      e.preventDefault()
      pick(results[active])
    } else if (e.key === 'Escape') setOpen(false)
  }

  const showList = open && results.length > 0
  return (
    <div className="search">
      <input
        className="input"
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-label="Buscar artículo de Wikipedia"
        placeholder={placeholder}
        value={query}
        disabled={disabled}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKeyDown}
      />
      {showList && (
        <ul className="search-list" role="listbox" id={listId}>
          {results.map((r, i) => (
            <li key={r} role="option" aria-selected={i === active} onMouseDown={() => pick(r)}>
              {r}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
