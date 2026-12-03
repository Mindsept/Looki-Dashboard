import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowDownRight, ArrowUpRight, BarChart3, CalendarDays, MessageSquareText, Send } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { AssistantChart } from '../components/AssistantChart'
import { PageHeading } from '../components/ui'
import { api } from '../data/api'
import type { AssistantAnswer, AssistantConfig, AssistantQuestion } from '../data/api-types'
import { formatNumber } from '../data/domain'
import { useLooki } from '../data/store'

const endpoint = '/api/v1/dashboard/assistant'
const examples = [
  { icon: BarChart3, title: 'Comparer les demandes Lio', question: 'Fais un graphique par semaine avec les demandes Lio, les réponses générées et les lectures terminées sur 30 jours.' },
  { icon: CalendarDays, title: 'Retrouver les séances', question: 'Quelles sont les prochaines séances et où puis-je les retrouver ?' },
  { icon: MessageSquareText, title: 'Résumer les trajets', question: 'Combien de trajets et de kilomètres ont été enregistrés sur les 7 derniers jours ? Où sont les cartes ?' },
]
type Turn = { id: string; scope: string | null; question: string; reply: AssistantAnswer }

export default function Assistant() {
  const { patients } = useLooki()
  const [params, setParams] = useSearchParams()
  const selected = patients.some(patient => patient.id === params.get('patient')) ? params.get('patient') : null
  const [config, setConfig] = useState<AssistantConfig | null>(null)
  const [configError, setConfigError] = useState('')
  const [model, setModel] = useState<AssistantConfig['default_model']>('gpt-6.2-sol')
  const [conversation, setTurns] = useState<Turn[]>([])
  const turns = conversation.filter(turn => turn.scope === selected)
  const [question, setQuestion] = useState('')
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const request = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    api<AssistantConfig>(endpoint + '/config', { signal: controller.signal }).then(value => {
      setConfig(value)
      setModel(value.default_model)
    }).catch((failure: Error) => {
      if (!controller.signal.aborted) setConfigError(failure.message)
    })
    return () => { controller.abort(); request.current?.abort() }
  }, [])

  useEffect(() => {
    if (turns.length) end.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [turns.length])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = question.trim()
    if (!text || pending || !config?.available) return
    const controller = new AbortController()
    request.current = controller
    setPending(text)
    setQuestion('')
    setError('')
    const history: NonNullable<AssistantQuestion['history']> = turns.slice(-3).flatMap(turn => [
      { role: 'user', content: turn.question },
      { role: 'assistant', content: turn.reply.answer.slice(0, 1200) },
    ])
    const body: AssistantQuestion = { question: text, model, patient_id: selected, history }
    try {
      const reply = await api<AssistantAnswer>(endpoint + '/ask', {
        method: 'POST', signal: controller.signal, body: JSON.stringify(body),
      }, 55_000)
      setTurns(items => [...items, { id: crypto.randomUUID(), scope: selected, question: text, reply }])
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : 'La demande a échoué.')
        setQuestion(text)
      }
    } finally {
      if (!controller.signal.aborted) setPending('')
    }
  }

  return <div className="page-stack">
    <PageHeading eyebrow="Données de suivi" title="Assistant LOOKi"
      description="Posez une question sur les dossiers accessibles ou demandez un graphique à partir de leurs données." />
    <section className="panel assistant-panel" aria-label="Assistant LOOKi">
      <div className="assistant-controls">
        <label>Modèle
          <select value={model} disabled={!config || !!pending} onChange={event => setModel(event.target.value as AssistantConfig['default_model'])}>
            {config ? config.models.map(item => <option key={item.id} value={item.id}>{item.label}</option>) : <option value={model}>Chargement…</option>}
          </select>
        </label>
        <label>Périmètre
          <select value={selected ?? ''} disabled={!!pending} onChange={event => {
            setParams(event.target.value ? { patient: event.target.value } : {}, { replace: true })
            setTurns([])
            setError('')
          }}>
            <option value="">Tous les dossiers accessibles</option>
            {patients.map(patient => <option value={patient.id} key={patient.id}>{patient.label}</option>)}
          </select>
        </label>
        {turns.length > 0 && <button className="button button-secondary" type="button" disabled={!!pending}
          onClick={() => { setTurns([]); setError(''); setQuestion(''); input.current?.focus() }}>Nouvelle conversation</button>}
      </div>
      {configError && <p role="alert" className="data-notice">{configError}</p>}
      {config?.reason && <p role="status" className="assistant-notice">{config.reason}</p>}
      {turns.length === 0 && !pending && <div className="assistant-examples">
        {examples.map(({ icon: Icon, title, question }) => <button key={title} type="button"
          onClick={() => { setQuestion(question); input.current?.focus() }}>
          <Icon size={18} aria-hidden="true" /><span>{title}</span><ArrowDownRight size={16} aria-hidden="true" />
        </button>)}
      </div>}
      {turns.length > 0 && <div className="assistant-turns" aria-label="Conversation">
        {turns.map(turn => <article key={turn.id} className="assistant-turn">
          <p className="assistant-question">{turn.question}</p>
          <div className="assistant-answer">
            <p className="assistant-answer-text">{turn.reply.answer}</p>
            {turn.reply.facts.length > 0 && <dl className="assistant-facts" aria-label="Totaux calculés par LOOKi">
              {turn.reply.facts.map(fact => <div key={fact.label}>
                <dt>{fact.label}</dt><dd>{formatNumber(fact.value, 2)} <small>{fact.unit}</small></dd>
              </div>)}
            </dl>}
            {turn.reply.chart && <AssistantChart chart={turn.reply.chart} />}
            {turn.reply.sources.length > 0 && <nav aria-label="Sources dans LOOKi" className="assistant-sources">
              {turn.reply.sources.map(source => <Link key={source.path} to={source.path}>
                {source.label}<ArrowUpRight size={14} aria-hidden="true" />
              </Link>)}
            </nav>}
            <small className="muted">{config?.models.find(item => item.id === turn.reply.model)?.label ?? turn.reply.model}</small>
          </div>
        </article>)}
        <div ref={end} />
      </div>}
      {pending && <><p className="assistant-question">{pending}</p><p role="status" className="assistant-progress">Recherche dans les dossiers…</p></>}
      {error && <p role="alert" className="data-notice">{error}</p>}
      <form className="assistant-composer" onSubmit={submit}>
        <label htmlFor="assistant-question">Votre question</label>
        <textarea ref={input} id="assistant-question" value={question} maxLength={1200} rows={3}
          placeholder="Ex. Montre les demandes Lio par semaine pour ce dossier." onChange={event => setQuestion(event.target.value)} />
        <div className="assistant-composer-footer">
          <span className="muted">{config?.demo ? 'Données fictives' : 'Évitez les noms et coordonnées dans votre question.'}</span>
          <button type="submit" className="button button-primary" disabled={!config?.available || !!pending || !question.trim()}>
            <Send size={16} aria-hidden="true" /> Envoyer
          </button>
        </div>
      </form>
    </section>
  </div>
}
