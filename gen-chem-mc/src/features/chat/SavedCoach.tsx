import { useContext, useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type DragEvent, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import type { ImageAttachment } from '../../../shared/images'
import type { SavedMessage } from '../../../shared/conversations'
import { MAX_MESSAGE_CHARACTERS } from '../../../shared/coach'
import { readImageFile } from '../../lib/imageAttachment'
import CoachMessage from '../../components/CoachMessage'
import { SidebarContext } from '../../components/SidebarContext'
import { Icon } from '../../components/AppLayout'
import ConversationList from './ConversationList'
import type { ConversationsApi } from './conversationsApi'
import { useConversations } from './useConversations'
import './chat.css'

const suggestions = ['Help me plan for my exam', 'I don’t know how to start this problem', 'Reflect on my last study session', 'Help me understand my study habits']
type History = ReturnType<typeof useConversations>

function SavedImage({ message, api }: { message: SavedMessage; api: ConversationsApi }) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const attachmentId = message.attachment?.id
  useEffect(() => {
    if (!attachmentId) return
    const controller = new AbortController()
    let objectUrl: string | undefined
    void api.image(message.conversationId, attachmentId, controller.signal).then(blob => {
      if (controller.signal.aborted) return
      objectUrl = URL.createObjectURL(blob)
      setUrl(objectUrl)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [api, message.conversationId, attachmentId, attempt])
  return url ? <img className="chat-image" src={url} alt="Saved problem attachment" onError={() => { setFailed(true); setUrl(null) }} />
    : failed ? <span className="chat-image-unavailable">Image unavailable. <button type="button" className="suggestion-chip" onClick={() => { setFailed(false); setUrl(null); setAttempt(value => value + 1) }}>Retry image</button></span>
      : <span role="status">Loading image…</span>
}

function ChatPanel({ history }: { history: History }) {
  const { chat } = history
  const [input, setInput] = useState('')
  const [image, setImage] = useState<ImageAttachment | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const [editing, setEditing] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const imageButton = useRef<HTMLButtonElement | null>(null)
  const inputFile = useRef<HTMLInputElement | null>(null)
  const composer = useRef<HTMLTextAreaElement | null>(null)
  const imageJob = useRef(0)
  const alive = useRef(true)
  const end = useRef<HTMLDivElement | null>(null)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'nearest' }) }, [chat.messages, chat.pending])
  const failed = chat.messages.at(-1)?.turnStatus === 'failed' ? chat.messages.findLast(message => message.role === 'user') : undefined
  const blocked = chat.pending || chat.loading || !!failed && !editing
  const empty = !chat.messages.length && !chat.loading && !history.selectedId
  useEffect(() => {
    if (!composer.current) return
    composer.current.style.height = 'auto'
    composer.current.style.height = Math.min(180, Math.max(56, composer.current.scrollHeight)) + 'px'
  }, [input])

  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const content = input.trim() || (image ? 'Help me think through the problem in this image.' : '')
    if (!content) { setImageError('Enter a message or attach an image.'); return }
    if (blocked || reading) return
    if (!history.send(content, image ?? undefined)) return
    setInput('')
    setImage(null)
    setEditing(false)
  }
  const attachImage = async (file: File) => {
    if (blocked) return
    const job = ++imageJob.current
    setReading(true)
    setImageError(null)
    try {
      const attachment = await readImageFile(file)
      if (alive.current && imageJob.current === job) {
        setImage(attachment)
        setPickerOpen(false)
        composer.current?.focus()
      }
    } catch (error) {
      if (alive.current && imageJob.current === job) setImageError(error instanceof Error ? error.message : 'The image could not be read.')
    } finally {
      if (alive.current && imageJob.current === job) setReading(false)
    }
  }
  const attachFiles = (files: readonly File[]) => {
    if (blocked || !files.length) return
    if (files.length !== 1) { setImageError('Choose one image at a time.'); return }
    void attachImage(files[0])
  }
  const chooseImage = (event: ChangeEvent<HTMLInputElement>) => {
    attachFiles(Array.from(event.target.files ?? []))
    event.target.value = ''
  }
  const pasteImage = (event: ClipboardEvent<HTMLFormElement>) => {
    const direct = Array.from(event.clipboardData.files)
    const files = direct.length ? direct : Array.from(event.clipboardData.items)
      .filter(item => item.kind === 'file').map(item => item.getAsFile()).filter((file): file is File => file !== null)
    if (!files.length) return
    event.preventDefault()
    attachFiles(files)
  }
  const dropImage = (event: DragEvent<HTMLElement>) => {
    const files = Array.from(event.dataTransfer.files)
    if (!files.length) return
    event.preventDefault()
    event.stopPropagation()
    attachFiles(files)
  }
  const closePicker = () => {
    setPickerOpen(false)
    imageJob.current++
    setReading(false)
    imageButton.current?.focus()
  }
  const edit = async () => {
    if (!failed) return
    setReading(true)
    setImageError(null)
    try {
      const original = await history.editInput(failed)
      if (!alive.current) return
      setInput(original.content)
      setImage(original.image ?? null)
      setEditing(true)
    } catch {
      if (alive.current) {
        setInput(failed.content)
        setEditing(true)
        setImageError('Attach the original image again if it could not be saved.')
      }
    } finally { if (alive.current) setReading(false) }
  }

  return <section className={'chat-active ' + (empty ? 'chat-empty' : 'chat-thread')} aria-label="Coach conversation">
    <header className="chat-intro">
      <h1 className="chat-active-title">{empty ? 'What would you like to work on?' : history.conversations.find(conversation => conversation.id === history.selectedId)?.title ?? 'New chat'}</h1>
      {empty && <p className="chat-intro-subtitle">A little clarity. A thoughtful plan. A place to start.</p>}
      <div className="card-privacy"><Icon name="lock" /><span>AI study coach · Saved privately to your account.</span></div>
    </header>
    {chat.loading && <p role="status">Loading messages…</p>}
    {chat.cursor && <button type="button" className="suggestion-chip" disabled={chat.loading || chat.pending} onClick={history.moreMessages}>Older messages</button>}
    <div className="conversation" role="log" aria-label="Conversation messages" aria-live="polite" aria-relevant="additions text" hidden={empty}>
      {chat.messages.map(message => <div key={message.id} className={'message-row ' + (message.role === 'user' ? 'student' : 'coach')}>
        {message.role === 'assistant' && <span className="coach-avatar" aria-hidden="true" />}
        {message.role === 'assistant' ? <CoachMessage content={message.content} /> : <div className="message">
          {history.localImage(message) ? <img className="chat-image" src={history.localImage(message)!.dataUrl} alt="Attached problem" />
            : message.attachment && <SavedImage message={message} api={history.api} />}
          <span>{message.content}</span>
          {message.turnStatus === 'failed' && <span className="chat-turn-status">{message.turnError?.code === 'DELIVERY_UNCONFIRMED'
            ? 'Save unconfirmed · retry before leaving this page' : 'Response failed · message retained'}</span>}
          {message.turnStatus === 'pending' && <span className="chat-turn-status">Response pending</span>}
        </div>}
      </div>)}
      <div ref={end} />
    </div>
    {chat.pending && <div className="message-row coach coach-pending" role="status" aria-label="Coach is thinking"><span className="coach-avatar" aria-hidden="true" />
      <div className="message thinking-message"><span>Thinking</span><span className="thinking-dots" aria-hidden="true"><i /><i /><i /></span></div>
    </div>}
    {(chat.error || failed) && <div className="coach-error" role="alert"><p>{chat.error ?? failed?.turnError?.message ?? 'This response was interrupted. Retry to continue.'}</p>
      <div className="coach-error-actions">{failed ? <>
        <button type="button" className="suggestion-chip" disabled={chat.pending || reading} onClick={() => { void history.retry(failed) }}>Retry</button>
        <button type="button" className="suggestion-chip" disabled={chat.pending || reading} onClick={() => { void edit() }}>Edit message</button>
      </> : <button type="button" className="suggestion-chip" disabled={chat.loading} onClick={history.refreshMessages}>Reload messages</button>}</div>
    </div>}
    <div className="chat-composer-area">
    {imageError && <p className="attachment-error" role="alert">{imageError}</p>}
    {reading && <p role="status">Preparing image…</p>}
    <form className="message-form image-message-form chat-composer" onSubmit={send} aria-busy={chat.pending || reading}
      onPaste={pasteImage} onDragOver={event => {
        if (Array.from(event.dataTransfer.types).includes('Files')) event.preventDefault()
      }} onDrop={dropImage}>
      {image && <div className="attachment-preview"><img src={image.dataUrl} alt="Attachment preview" /><span>{image.name}</span>
        <button type="button" className="suggestion-chip" disabled={chat.pending} onClick={() => { imageJob.current++; setReading(false); setImage(null); setImageError(null) }}>Remove</button>
      </div>}
      <textarea ref={composer} rows={2} className="message-input" aria-label="Message to coach" placeholder="Ask your study coach"
        maxLength={MAX_MESSAGE_CHARACTERS} value={input} disabled={blocked} onChange={event => setInput(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            event.currentTarget.form?.requestSubmit()
          }
        }} />
      <div className="composer-row">
        <button ref={imageButton} type="button" className="attach-button" aria-label="Attach image" aria-expanded={pickerOpen} title="Attach a JPEG or PNG" disabled={blocked || reading} onClick={() => { if (pickerOpen) closePicker(); else setPickerOpen(true) }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8" cy="8" r="1.5" /><path d="m4 17 5-5 4 4 3-3 5 5" /></svg>
        </button>
        <span className="chat-composer-hint">Your study coach</span>
        <button type="submit" className="send-button" disabled={blocked || reading || !input.trim() && !image}>{chat.pending ? 'Thinking…' : 'Send'}
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6" /></svg>
        </button>
      </div>
      {pickerOpen && <section className="image-picker" aria-label="Attach an image" onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closePicker() }
      }}>
        <div className="image-picker-heading"><strong>Add an image</strong><button type="button" className="suggestion-chip" onClick={closePicker}>Close image chooser</button></div>
        <div className="image-dropzone" role="group" aria-label="Image drop zone"
          onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy' }} onDrop={dropImage}>
          <p>Drag and drop an image here</p>
          <button type="button" className="suggestion-chip" disabled={blocked || reading} onClick={() => inputFile.current?.click()}>Choose file</button>
          <p>One JPEG or PNG, up to 2 MB. You can also paste an image into your message.</p>
        </div>
      </section>}
      <input type="file" ref={inputFile} accept="image/png,image/jpeg" aria-label="Choose a JPEG or PNG image" hidden disabled={blocked || reading} onChange={event => { void chooseImage(event) }} />
    </form>
    {empty && <div className="suggestions" aria-label="Suggested prompts">{suggestions.map(suggestion => <button type="button" className="suggestion-chip" key={suggestion} disabled={blocked}
      onClick={() => { setInput(suggestion); composer.current?.focus() }}>{suggestion}</button>)}</div>}
    <p className="attachment-help">Paste, drop, or attach one JPEG or PNG up to 2 MB. Saved images are private and expire with the chat.</p>
    </div>
  </section>
}

export default function SavedCoach({ active = true }: { active?: boolean }) {
  const history = useConversations()
  const sidebar = useContext(SidebarContext)
  const conversationList = <ConversationList conversations={history.conversations} selectedId={history.selectedId} loading={history.listLoading} error={history.listError}
    hasMore={!!history.listCursor} onSelect={history.select} onNew={history.newChat} onMore={history.moreConversations} onRetry={history.refreshList} />
  return <>
    {active && sidebar && createPortal(conversationList, sidebar)}
    <div className="chat-workspace">
      {active && !sidebar && conversationList}
      <ChatPanel key={history.selectedId ?? 'new-' + history.draftVersion} history={history} />
    </div>
  </>
}
