'use client'

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import type { AIAgentResponse } from '@/lib/aiAgent'
import { uploadAndTrainDocument, validateFile } from '@/lib/ragKnowledgeBase'
import parseLLMJson from '@/lib/jsonParser'
import { cn } from '@/lib/utils'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { FiUpload, FiTrash2, FiEdit3, FiCheck, FiX, FiChevronLeft, FiChevronRight, FiShuffle, FiDownload, FiSearch, FiFile, FiBookOpen, FiCopy, FiRotateCcw } from 'react-icons/fi'
import { HiOutlineSparkles, HiOutlineDocumentText, HiOutlineAcademicCap, HiOutlineLightBulb } from 'react-icons/hi'
import { BsCardText, BsTable, BsGrid3X3Gap } from 'react-icons/bs'

// ============================================================
// Constants
// ============================================================
const AGENT_ID = '699b24efefd91aca1f09f5e0'
const RAG_ID = '699b24d8e12ce1682031674d'

// ============================================================
// TypeScript Interfaces
// ============================================================
interface Flashcard {
  id: number
  front: string
  back: string
  card_type: 'QA' | 'Cloze'
  difficulty: 'Beginner' | 'Expert'
  topic: string
  confidence?: 'Easy' | 'Medium' | 'Hard' | null
}

interface TopicGroup {
  topic_name: string
  cards: {
    id: number
    front: string
    back: string
    card_type: string
    difficulty: string
  }[]
}

interface FlashcardResponse {
  total_cards: number
  topics: TopicGroup[]
  summary: string
}

interface UploadedFileInfo {
  name: string
  size: number
  type: string
}

// ============================================================
// Sample Data
// ============================================================
const SAMPLE_DATA: FlashcardResponse = {
  total_cards: 12,
  topics: [
    {
      topic_name: 'Photosynthesis',
      cards: [
        { id: 1, front: 'What is the primary pigment involved in photosynthesis?', back: 'Chlorophyll a is the primary pigment. It absorbs red and blue light while reflecting green light.', card_type: 'QA', difficulty: 'Beginner' },
        { id: 2, front: 'The light-dependent reactions occur in the ___ of the chloroplast.', back: 'thylakoid membranes', card_type: 'Cloze', difficulty: 'Beginner' },
        { id: 3, front: 'What are the two stages of photosynthesis?', back: 'Light-dependent reactions (in thylakoids) and the Calvin Cycle (in the stroma).', card_type: 'QA', difficulty: 'Beginner' },
        { id: 4, front: 'Write the overall equation for photosynthesis.', back: '6CO2 + 6H2O + light energy -> C6H12O6 + 6O2', card_type: 'QA', difficulty: 'Expert' },
      ]
    },
    {
      topic_name: 'Cellular Respiration',
      cards: [
        { id: 5, front: 'What is the net ATP yield of glycolysis?', back: '2 ATP molecules per glucose molecule (gross yield is 4 ATP, but 2 are consumed).', card_type: 'QA', difficulty: 'Beginner' },
        { id: 6, front: 'The Krebs Cycle takes place in the ___ of the mitochondria.', back: 'matrix', card_type: 'Cloze', difficulty: 'Beginner' },
        { id: 7, front: 'What molecule is the final electron acceptor in the electron transport chain?', back: 'Oxygen (O2). It combines with electrons and H+ ions to form water.', card_type: 'QA', difficulty: 'Expert' },
        { id: 8, front: 'How many ATP molecules are produced per glucose molecule during aerobic respiration?', back: 'Approximately 36-38 ATP molecules (theoretical maximum).', card_type: 'QA', difficulty: 'Expert' },
      ]
    },
    {
      topic_name: 'Cell Structure',
      cards: [
        { id: 9, front: 'What is the function of the endoplasmic reticulum?', back: 'Rough ER: protein synthesis and folding. Smooth ER: lipid synthesis and detoxification.', card_type: 'QA', difficulty: 'Beginner' },
        { id: 10, front: 'Ribosomes are made of ___ and protein.', back: 'rRNA (ribosomal RNA)', card_type: 'Cloze', difficulty: 'Beginner' },
        { id: 11, front: 'Name three organelles found in plant cells but not animal cells.', back: 'Cell wall, chloroplasts, and large central vacuole.', card_type: 'QA', difficulty: 'Beginner' },
        { id: 12, front: 'What is the fluid mosaic model?', back: 'A model describing the cell membrane as a dynamic structure with phospholipid bilayer and embedded proteins that can move laterally.', card_type: 'QA', difficulty: 'Expert' },
      ]
    }
  ],
  summary: 'Extracted 12 flashcards from the Biology study guide covering three major topics: Photosynthesis, Cellular Respiration, and Cell Structure. Cards cover key definitions, processes, and equations with a mix of Q&A and Cloze deletion formats.'
}

// ============================================================
// Helpers
// ============================================================
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

function getFileExtension(name: string): string {
  const ext = name.split('.').pop()?.toUpperCase() ?? ''
  return ext
}

function exportCSV(cards: Flashcard[]) {
  const header = 'Front,Back,Type,Topic'
  const rows = cards.map(c =>
    `"${(c.front ?? '').replace(/"/g, '""')}","${(c.back ?? '').replace(/"/g, '""')}","${c.card_type ?? ''}","${(c.topic ?? '').replace(/"/g, '""')}"`
  )
  const csv = [header, ...rows].join('\n')
  downloadFile(csv, 'flashcards.csv', 'text/csv')
}

function exportTSV(cards: Flashcard[]) {
  const rows = cards.map(c => `${c.front ?? ''}\t${c.back ?? ''}`)
  const tsv = rows.join('\n')
  downloadFile(tsv, 'flashcards.tsv', 'text/tab-separated-values')
}

function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### ')) return <h4 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## ')) return <h3 key={i} className="font-semibold text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# ')) return <h2 key={i} className="font-bold text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line)) return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm">{formatInline(line)}</p>
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? <strong key={i} className="font-semibold">{part}</strong> : part
  )
}

// ============================================================
// Processing Steps
// ============================================================
const PROCESSING_STEPS = [
  'Reading document structure...',
  'Identifying key concepts...',
  'Grouping by topics...',
  'Generating atomic flashcards...',
  'Formatting output...',
]

// ============================================================
// ErrorBoundary
// ============================================================
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button onClick={() => this.setState({ hasError: false, error: '' })} className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm">
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ============================================================
// Sub-components
// ============================================================

function ProcessingScreen({ currentStep }: { currentStep: number }) {
  return (
    <div className="flex-1 flex items-center justify-center">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary/10 mb-4">
            <HiOutlineSparkles className="w-8 h-8 text-primary animate-pulse" />
          </div>
          <h2 className="text-xl font-bold tracking-tight text-foreground">Generating Flashcards</h2>
          <p className="text-sm text-muted-foreground mt-1">AI is analyzing your document</p>
        </div>
        <div className="space-y-3">
          {PROCESSING_STEPS.map((step, idx) => (
            <div key={idx} className={cn("flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-300", idx < currentStep ? "bg-primary/10 text-foreground" : idx === currentStep ? "bg-card border border-primary/30 shadow-md animate-step-in" : "opacity-30 text-muted-foreground")}>
              <div className={cn("w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold shrink-0", idx < currentStep ? "bg-primary text-primary-foreground" : idx === currentStep ? "bg-primary/20 text-primary border border-primary/40" : "bg-muted text-muted-foreground")}>
                {idx < currentStep ? <FiCheck className="w-3 h-3" /> : idx + 1}
              </div>
              <span className="text-sm font-medium">{step}</span>
            </div>
          ))}
        </div>
        <Progress value={((currentStep + 1) / PROCESSING_STEPS.length) * 100} className="h-2 mt-4" />
      </div>
    </div>
  )
}

function FlipCard({ card, isFlipped, onFlip }: { card: Flashcard; isFlipped: boolean; onFlip: () => void }) {
  return (
    <div className="w-full max-w-2xl mx-auto cursor-pointer" style={{ perspective: '1200px' }} onClick={onFlip}>
      <div className={cn("flip-card-inner relative w-full", isFlipped ? 'flipped' : '')} style={{ minHeight: '320px' }}>
        <div className="flip-card-front absolute inset-0 rounded-2xl bg-card border border-border shadow-xl p-8 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <Badge variant="outline" className="text-xs">{card.topic}</Badge>
            <Badge className={cn("text-xs", card.card_type === 'Cloze' ? 'bg-accent text-accent-foreground' : 'bg-primary text-primary-foreground')}>{card.card_type}</Badge>
          </div>
          <div className="flex-1 flex items-center justify-center">
            <p className="text-xl font-semibold text-center leading-relaxed text-foreground">{card.front}</p>
          </div>
          <p className="text-xs text-muted-foreground text-center mt-4">Click to reveal answer</p>
        </div>
        <div className="flip-card-back absolute inset-0 rounded-2xl bg-card border border-primary/30 shadow-xl p-8 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <Badge variant="outline" className="text-xs">{card.topic}</Badge>
            <Badge variant="secondary" className="text-xs">Answer</Badge>
          </div>
          <div className="flex-1 flex items-center justify-center">
            <p className="text-lg text-center leading-relaxed text-foreground">{card.back}</p>
          </div>
          <p className="text-xs text-muted-foreground text-center mt-4">Click to see question</p>
        </div>
      </div>
    </div>
  )
}

function InlineEdit({ value, onSave, onCancel }: { value: string; onSave: (v: string) => void; onCancel: () => void }) {
  const [editValue, setEditValue] = useState(value)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  return (
    <div className="flex items-center gap-1">
      <Input ref={inputRef} value={editValue} onChange={(e) => setEditValue(e.target.value)} className="h-7 text-xs" onKeyDown={(e) => { if (e.key === 'Enter') onSave(editValue); if (e.key === 'Escape') onCancel() }} />
      <button onClick={() => onSave(editValue)} className="p-1 rounded hover:bg-primary/10 text-primary"><FiCheck className="w-3.5 h-3.5" /></button>
      <button onClick={onCancel} className="p-1 rounded hover:bg-destructive/10 text-destructive"><FiX className="w-3.5 h-3.5" /></button>
    </div>
  )
}

// ============================================================
// Main Page Component
// ============================================================
export default function Page() {
  // Screen state
  const [screen, setScreen] = useState<'upload' | 'processing' | 'results'>('upload')
  const [mode, setMode] = useState<'preview' | 'study'>('preview')

  // Upload state
  const [uploadedFile, setUploadedFile] = useState<UploadedFileInfo | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploadSuccess, setUploadSuccess] = useState(false)
  const [isDragOver, setIsDragOver] = useState(false)

  // Config state
  const [difficultyLevel, setDifficultyLevel] = useState<'Beginner' | 'Expert'>('Beginner')
  const [cardType, setCardType] = useState<'QA' | 'Cloze'>('QA')

  // Processing state
  const [processingStep, setProcessingStep] = useState(0)
  const processingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Results state
  const [cards, setCards] = useState<Flashcard[]>([])
  const [topics, setTopics] = useState<string[]>([])
  const [summary, setSummary] = useState('')
  const [totalCards, setTotalCards] = useState(0)
  const [agentError, setAgentError] = useState<string | null>(null)
  const [artifactFiles, setArtifactFiles] = useState<{ file_url: string }[]>([])

  // Preview mode state
  const [searchQuery, setSearchQuery] = useState('')
  const [activeTopicFilter, setActiveTopicFilter] = useState('All')
  const [editingCell, setEditingCell] = useState<{ cardId: number; field: 'front' | 'back' } | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null)

  // Study mode state
  const [currentCardIndex, setCurrentCardIndex] = useState(0)
  const [isFlipped, setIsFlipped] = useState(false)
  const [shuffled, setShuffled] = useState(false)
  const [studyTopicFilter, setStudyTopicFilter] = useState('All')
  const [shuffledOrder, setShuffledOrder] = useState<number[]>([])

  // Agent status
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [isAgentWorking, setIsAgentWorking] = useState(false)

  // Sample data toggle
  const [showSampleData, setShowSampleData] = useState(false)

  // Saved data restore
  const [hasSavedData, setHasSavedData] = useState(false)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)

  // Check for saved data on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('flashforge_cards')
      if (saved) {
        setHasSavedData(true)
      }
    } catch {
      // ignore
    }
  }, [])

  // Flatten topics into flat card list
  const loadFlashcardData = useCallback((data: FlashcardResponse) => {
    const topicNames: string[] = []
    const flatCards: Flashcard[] = []

    if (Array.isArray(data?.topics)) {
      data.topics.forEach(topic => {
        const tName = topic?.topic_name ?? 'General'
        if (!topicNames.includes(tName)) topicNames.push(tName)
        if (Array.isArray(topic?.cards)) {
          topic.cards.forEach(card => {
            flatCards.push({
              id: card?.id ?? flatCards.length + 1,
              front: card?.front ?? '',
              back: card?.back ?? '',
              card_type: (card?.card_type === 'Cloze' ? 'Cloze' : 'QA') as 'QA' | 'Cloze',
              difficulty: (card?.difficulty === 'Expert' ? 'Expert' : 'Beginner') as 'Beginner' | 'Expert',
              topic: tName,
              confidence: null,
            })
          })
        }
      })
    }

    setCards(flatCards)
    setTopics(topicNames)
    setTotalCards(data?.total_cards ?? flatCards.length)
    setSummary(data?.summary ?? '')
  }, [])

  // Sample data effect
  useEffect(() => {
    if (showSampleData && screen === 'upload') {
      loadFlashcardData(SAMPLE_DATA)
      setScreen('results')
      setMode('preview')
    } else if (!showSampleData && screen === 'results' && !uploadedFile && !uploadSuccess) {
      setCards([])
      setTopics([])
      setSummary('')
      setTotalCards(0)
      setScreen('upload')
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSampleData])

  // Build study cards
  const studyCards = useMemo(() => {
    let filtered = [...cards]
    if (studyTopicFilter !== 'All') {
      filtered = filtered.filter(c => c.topic === studyTopicFilter)
    }
    if (shuffled && shuffledOrder.length > 0) {
      const orderMap = new Map(shuffledOrder.map((origIdx, newIdx) => [origIdx, newIdx]))
      const indexed = filtered.map((c, i) => ({ card: c, origIdx: i }))
      indexed.sort((a, b) => (orderMap.get(a.origIdx) ?? a.origIdx) - (orderMap.get(b.origIdx) ?? b.origIdx))
      return indexed.map(x => x.card)
    }
    return filtered
  }, [cards, studyTopicFilter, shuffled, shuffledOrder])

  // Keyboard navigation for study mode
  useEffect(() => {
    if (screen !== 'results' || mode !== 'study') return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        setIsFlipped(false)
        setCurrentCardIndex(prev => (prev > 0 ? prev - 1 : studyCards.length - 1))
      }
      if (e.key === 'ArrowRight') {
        setIsFlipped(false)
        setCurrentCardIndex(prev => (prev < studyCards.length - 1 ? prev + 1 : 0))
      }
      if (e.key === ' ') {
        e.preventDefault()
        setIsFlipped(f => !f)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [screen, mode, studyCards.length])

  // File handling
  const handleFileSelect = useCallback(async (file: File) => {
    setUploadError(null)
    setUploadSuccess(false)

    const validation = validateFile(file)
    if (!validation.valid) {
      setUploadError(validation.error ?? 'Unsupported file type')
      return
    }

    setUploading(true)
    setUploadedFile({ name: file.name, size: file.size, type: file.type })

    try {
      const result = await uploadAndTrainDocument(RAG_ID, file)
      if (result.success) {
        setUploadSuccess(true)
      } else {
        setUploadError(result.error ?? 'Upload failed')
        setUploadedFile(null)
      }
    } catch {
      setUploadError('Upload failed. Please try again.')
      setUploadedFile(null)
    } finally {
      setUploading(false)
    }
  }, [])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(false)
    const file = e.dataTransfer.files?.[0]
    if (file) handleFileSelect(file)
  }, [handleFileSelect])

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(false)
  }, [])

  const handleFileInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) handleFileSelect(file)
  }, [handleFileSelect])

  // Extract flashcards
  const handleExtract = useCallback(async () => {
    setScreen('processing')
    setProcessingStep(0)
    setAgentError(null)

    let step = 0
    processingTimerRef.current = setInterval(() => {
      step++
      if (step < PROCESSING_STEPS.length) {
        setProcessingStep(step)
      } else {
        if (processingTimerRef.current) clearInterval(processingTimerRef.current)
      }
    }, 2200)

    const message = `Analyze the uploaded document and extract flashcards.
Difficulty Level: ${difficultyLevel}
Card Type: ${cardType === 'QA' ? 'Q&A (question and answer pairs)' : 'Cloze Deletion (fill-in-the-blank)'}
Extract all key concepts, definitions, dates, formulas, and important facts.
Group the flashcards by detected topics or chapters.
For ${difficultyLevel === 'Beginner' ? 'Beginner level: focus on core concepts and main definitions only' : 'Expert level: provide comprehensive coverage including nuances and exceptions'}.`

    setActiveAgentId(AGENT_ID)
    setIsAgentWorking(true)

    try {
      const result = await callAIAgent(message, AGENT_ID)

      if (processingTimerRef.current) clearInterval(processingTimerRef.current)
      setProcessingStep(PROCESSING_STEPS.length)
      setIsAgentWorking(false)
      setActiveAgentId(null)

      if (!result.success) {
        setAgentError(result.error ?? 'Failed to generate flashcards')
        setScreen('upload')
        return
      }

      const agentResult = result?.response?.result
      let flashcardData: FlashcardResponse | null = null

      if (agentResult && Array.isArray(agentResult?.topics)) {
        flashcardData = agentResult as unknown as FlashcardResponse
      }

      if (!flashcardData && agentResult) {
        const parsed = parseLLMJson(agentResult)
        if (parsed && Array.isArray(parsed?.topics)) {
          flashcardData = parsed as FlashcardResponse
        }
      }

      if (!flashcardData && result?.raw_response) {
        const parsed = parseLLMJson(result.raw_response)
        if (parsed && Array.isArray(parsed?.topics)) {
          flashcardData = parsed as FlashcardResponse
        }
      }

      if (!flashcardData && result?.response?.message) {
        const parsed = parseLLMJson(result.response.message)
        if (parsed && Array.isArray(parsed?.topics)) {
          flashcardData = parsed as FlashcardResponse
        }
      }

      const files = Array.isArray(result?.module_outputs?.artifact_files)
        ? result.module_outputs!.artifact_files
        : []
      setArtifactFiles(files)

      if (flashcardData) {
        loadFlashcardData(flashcardData)
        setScreen('results')
        setMode('preview')
      } else {
        setAgentError('Could not parse flashcard data from the response. Please try again.')
        setScreen('upload')
      }
    } catch {
      if (processingTimerRef.current) clearInterval(processingTimerRef.current)
      setIsAgentWorking(false)
      setActiveAgentId(null)
      setAgentError('An unexpected error occurred. Please try again.')
      setScreen('upload')
    }
  }, [difficultyLevel, cardType, loadFlashcardData])

  // Card editing
  const handleSaveEdit = useCallback((cardId: number, field: 'front' | 'back', value: string) => {
    setCards(prev => prev.map(c => c.id === cardId ? { ...c, [field]: value } : c))
    setEditingCell(null)
  }, [])

  const handleDeleteCard = useCallback((cardId: number) => {
    setCards(prev => prev.filter(c => c.id !== cardId))
    setDeleteConfirm(null)
  }, [])

  // Study mode navigation
  const navigateCard = useCallback((direction: 'prev' | 'next') => {
    setIsFlipped(false)
    setCurrentCardIndex(prev => {
      const len = studyCards.length
      if (len === 0) return 0
      if (direction === 'prev') return prev > 0 ? prev - 1 : len - 1
      return prev < len - 1 ? prev + 1 : 0
    })
  }, [studyCards.length])

  const handleConfidence = useCallback((confidence: 'Easy' | 'Medium' | 'Hard') => {
    if (studyCards[currentCardIndex]) {
      const cardId = studyCards[currentCardIndex].id
      setCards(prev => prev.map(c => c.id === cardId ? { ...c, confidence } : c))
    }
    setTimeout(() => navigateCard('next'), 400)
  }, [currentCardIndex, navigateCard, studyCards])

  const handleShuffle = useCallback(() => {
    if (!shuffled) {
      const order = Array.from({ length: cards.length }, (_, i) => i)
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        const temp = order[i]
        order[i] = order[j]
        order[j] = temp
      }
      setShuffledOrder(order)
    }
    setShuffled(s => !s)
    setCurrentCardIndex(0)
    setIsFlipped(false)
  }, [shuffled, cards.length])

  // Filtered cards for preview table
  const filteredCards = useMemo(() => {
    let result = [...cards]
    if (activeTopicFilter !== 'All') {
      result = result.filter(c => c.topic === activeTopicFilter)
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      result = result.filter(c =>
        (c.front?.toLowerCase() ?? '').includes(q) ||
        (c.back?.toLowerCase() ?? '').includes(q) ||
        (c.topic?.toLowerCase() ?? '').includes(q)
      )
    }
    return result
  }, [cards, activeTopicFilter, searchQuery])

  // localStorage save
  const handleSave = useCallback(() => {
    try {
      localStorage.setItem('flashforge_cards', JSON.stringify({
        cards,
        topics,
        summary,
        totalCards,
        timestamp: Date.now(),
      }))
      setHasSavedData(true)
      setSaveMessage('Cards saved successfully!')
      setTimeout(() => setSaveMessage(null), 2500)
    } catch {
      setSaveMessage('Failed to save.')
      setTimeout(() => setSaveMessage(null), 2500)
    }
  }, [cards, topics, summary, totalCards])

  // Restore from localStorage
  const handleRestore = useCallback(() => {
    try {
      const saved = localStorage.getItem('flashforge_cards')
      if (saved) {
        const data = JSON.parse(saved)
        if (Array.isArray(data?.cards)) {
          setCards(data.cards)
          setTopics(Array.isArray(data?.topics) ? data.topics : [])
          setSummary(data?.summary ?? '')
          setTotalCards(data?.totalCards ?? data.cards.length)
          setScreen('results')
          setMode('preview')
        }
      }
    } catch {
      // ignore
    }
  }, [])

  // Reset
  const handleReset = useCallback(() => {
    setScreen('upload')
    setCards([])
    setTopics([])
    setSummary('')
    setTotalCards(0)
    setUploadedFile(null)
    setUploadSuccess(false)
    setUploadError(null)
    setAgentError(null)
    setArtifactFiles([])
    setShowSampleData(false)
    setCurrentCardIndex(0)
    setIsFlipped(false)
    setShuffled(false)
    setShuffledOrder([])
  }, [])

  // Confidence stats
  const confidenceStats = useMemo(() => {
    const easy = cards.filter(c => c.confidence === 'Easy').length
    const medium = cards.filter(c => c.confidence === 'Medium').length
    const hard = cards.filter(c => c.confidence === 'Hard').length
    const unrated = cards.filter(c => !c.confidence).length
    return { easy, medium, hard, unrated }
  }, [cards])

  // ============================================================
  // RENDER
  // ============================================================
  const isStudyMode = screen === 'results' && mode === 'study'

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground flex">
        {/* ============ SIDEBAR ============ */}
        <aside className={cn("shrink-0 border-r border-border bg-card flex flex-col h-screen sticky top-0 transition-all duration-300", isStudyMode ? 'w-0 overflow-hidden border-none' : 'w-80')}>
          {/* Brand */}
          <div className="p-5 border-b border-border">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
                <HiOutlineSparkles className="w-5 h-5 text-primary" />
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight text-primary">FlashForge</h1>
                <p className="text-[11px] text-muted-foreground leading-none">AI Flashcard Generator</p>
              </div>
            </div>
          </div>

          {/* Sample data toggle */}
          <div className="px-5 pt-4 pb-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Sample Data</span>
              <button
                onClick={() => setShowSampleData(s => !s)}
                className={cn("relative w-10 h-5 rounded-full transition-colors duration-200", showSampleData ? 'bg-primary' : 'bg-muted')}
                aria-label="Toggle sample data"
              >
                <span className={cn("absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform duration-200 shadow-sm", showSampleData ? 'translate-x-5' : '')} />
              </button>
            </div>
          </div>

          <ScrollArea className="flex-1">
            <div className="p-5 space-y-5">
              {/* Dropzone */}
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2 block">Document</label>
                <div
                  onDrop={handleDrop}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  className={cn("relative rounded-xl border-2 border-dashed p-5 text-center transition-all duration-200 cursor-pointer", isDragOver ? 'border-primary bg-primary/5 scale-[1.02]' : 'border-border hover:border-primary/40 hover:bg-muted/30', uploading && 'opacity-60 pointer-events-none')}
                  onClick={() => {
                    if (!uploading && !uploadedFile) {
                      document.getElementById('file-input')?.click()
                    }
                  }}
                >
                  <input id="file-input" type="file" className="hidden" accept=".pdf,.docx,.txt" onChange={handleFileInputChange} />

                  {!uploadedFile ? (
                    <>
                      <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-3">
                        <FiUpload className="w-5 h-5 text-primary" />
                      </div>
                      <p className="text-sm font-medium text-foreground mb-1">
                        {uploading ? 'Uploading...' : 'Drop your file here'}
                      </p>
                      <p className="text-xs text-muted-foreground mb-3">or click to browse</p>
                      <div className="flex items-center justify-center gap-2">
                        <Badge variant="outline" className="text-[10px]">PDF</Badge>
                        <Badge variant="outline" className="text-[10px]">DOCX</Badge>
                        <Badge variant="outline" className="text-[10px]">TXT</Badge>
                      </div>
                    </>
                  ) : (
                    <div className="flex items-start gap-3 text-left">
                      <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                        <FiFile className="w-5 h-5 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{uploadedFile.name}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{formatFileSize(uploadedFile.size)}</p>
                        <div className="flex items-center gap-2 mt-1.5">
                          <Badge variant="secondary" className="text-[10px]">{getFileExtension(uploadedFile.name)}</Badge>
                          {uploadSuccess && <Badge className="text-[10px] bg-green-600/15 text-green-700 border border-green-600/25 hover:bg-green-600/20">Uploaded</Badge>}
                          {uploading && <Badge variant="outline" className="text-[10px] animate-pulse">Uploading...</Badge>}
                        </div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          setUploadedFile(null)
                          setUploadSuccess(false)
                          setUploadError(null)
                        }}
                        className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                      >
                        <FiX className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
                {uploadError && (
                  <p className="text-xs text-destructive mt-2 flex items-center gap-1">
                    <FiX className="w-3 h-3 shrink-0" /> {uploadError}
                  </p>
                )}
              </div>

              <Separator />

              {/* Difficulty Level */}
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2 block">Difficulty</label>
                <div className="flex rounded-xl bg-muted p-1">
                  {(['Beginner', 'Expert'] as const).map(level => (
                    <button
                      key={level}
                      onClick={() => setDifficultyLevel(level)}
                      className={cn("flex-1 text-sm font-medium py-2 rounded-lg transition-all duration-200", difficultyLevel === level ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </div>

              {/* Card Type */}
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2 block">Card Type</label>
                <div className="space-y-2">
                  {[
                    { value: 'QA' as const, label: 'Q&A', desc: 'Question and answer pairs' },
                    { value: 'Cloze' as const, label: 'Cloze Deletion', desc: 'Fill-in-the-blank format' },
                  ].map(opt => (
                    <button
                      key={opt.value}
                      onClick={() => setCardType(opt.value)}
                      className={cn("w-full text-left px-4 py-3 rounded-xl border transition-all duration-200", cardType === opt.value ? 'border-primary bg-primary/5 shadow-sm' : 'border-border hover:border-primary/30')}
                    >
                      <div className="flex items-center gap-3">
                        <div className={cn("w-4 h-4 rounded-full border-2 flex items-center justify-center transition-colors", cardType === opt.value ? 'border-primary' : 'border-muted-foreground/40')}>
                          {cardType === opt.value && <div className="w-2 h-2 rounded-full bg-primary" />}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-foreground">{opt.label}</p>
                          <p className="text-[11px] text-muted-foreground">{opt.desc}</p>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <Separator />

              {/* Extract Button */}
              <Button
                onClick={handleExtract}
                disabled={!uploadSuccess || screen === 'processing' || isAgentWorking}
                className={cn("w-full h-12 text-sm font-semibold rounded-xl transition-all", uploadSuccess && screen !== 'processing' && !isAgentWorking ? 'glow-pulse' : '')}
              >
                {isAgentWorking ? (
                  <span className="flex items-center gap-2">
                    <HiOutlineSparkles className="w-4 h-4 animate-spin" />
                    Generating...
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <HiOutlineSparkles className="w-4 h-4" />
                    Extract Flashcards
                  </span>
                )}
              </Button>

              {/* Restore saved */}
              {hasSavedData && screen === 'upload' && (
                <Button variant="outline" onClick={handleRestore} className="w-full text-sm rounded-xl">
                  <FiRotateCcw className="w-4 h-4 mr-2" />
                  Restore Saved Cards
                </Button>
              )}

              {/* Results sidebar extras */}
              {screen === 'results' && mode === 'preview' && (
                <>
                  <Separator />

                  {/* Export */}
                  <div>
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2 block">Export</label>
                    <div className="space-y-2">
                      <Button variant="outline" className="w-full text-sm rounded-xl justify-start" onClick={() => exportCSV(cards)}>
                        <FiDownload className="w-4 h-4 mr-2" />
                        CSV (Anki)
                      </Button>
                      <Button variant="outline" className="w-full text-sm rounded-xl justify-start" onClick={() => exportTSV(cards)}>
                        <FiDownload className="w-4 h-4 mr-2" />
                        TSV (Quizlet)
                      </Button>
                    </div>
                  </div>

                  {/* Save */}
                  <Button variant="secondary" onClick={handleSave} className="w-full text-sm rounded-xl">
                    <FiCopy className="w-4 h-4 mr-2" />
                    Save Locally
                  </Button>
                  {saveMessage && (
                    <p className="text-xs text-center text-green-600 font-medium">{saveMessage}</p>
                  )}

                  {/* Artifact files */}
                  {artifactFiles.length > 0 && (
                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2 block">Generated Files</label>
                      <div className="space-y-1.5">
                        {artifactFiles.map((f, idx) => (
                          <a key={idx} href={f?.file_url ?? '#'} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/50 hover:bg-muted transition-colors text-sm text-foreground">
                            <FiFile className="w-4 h-4 text-primary shrink-0" />
                            <span className="truncate">Download File {idx + 1}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Summary */}
                  {summary && (
                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2 block">Summary</label>
                      <div className="text-muted-foreground bg-muted/30 rounded-xl p-3">
                        {renderMarkdown(summary)}
                      </div>
                    </div>
                  )}

                  {/* New Session */}
                  <Button variant="ghost" onClick={handleReset} className="w-full text-sm rounded-xl text-muted-foreground">
                    <FiRotateCcw className="w-4 h-4 mr-2" />
                    New Session
                  </Button>
                </>
              )}
            </div>
          </ScrollArea>

          {/* Agent Status Footer */}
          <div className="p-4 border-t border-border">
            <div className="flex items-center gap-2">
              <div className={cn("w-2 h-2 rounded-full shrink-0", isAgentWorking ? 'bg-green-500 animate-pulse' : 'bg-muted-foreground/30')} />
              <span className="text-[11px] text-muted-foreground truncate">
                Flashcard Extraction Agent
              </span>
            </div>
          </div>
        </aside>

        {/* ============ MAIN CONTENT ============ */}
        <main className="flex-1 flex flex-col min-h-screen overflow-hidden">

          {/* UPLOAD SCREEN */}
          {screen === 'upload' && (
            <div className="flex-1 flex items-center justify-center p-8">
              <div className="text-center max-w-lg">
                <div className="w-20 h-20 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-6">
                  <HiOutlineDocumentText className="w-10 h-10 text-primary" />
                </div>
                <h2 className="text-2xl font-bold tracking-tight text-foreground mb-3">Upload a document to generate flashcards</h2>
                <p className="text-muted-foreground text-sm leading-relaxed mb-6">
                  Upload a PDF, DOCX, or TXT file and FlashForge will automatically extract key concepts, definitions, and facts into study-ready flashcards grouped by topic.
                </p>
                <div className="flex items-center justify-center gap-6 text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <HiOutlineAcademicCap className="w-5 h-5 text-primary" />
                    <span className="text-xs">Auto-grouped topics</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <HiOutlineLightBulb className="w-5 h-5 text-primary" />
                    <span className="text-xs">Q&A or Cloze</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <FiDownload className="w-5 h-5 text-primary" />
                    <span className="text-xs">Export to Anki</span>
                  </div>
                </div>
                {agentError && (
                  <div className="mt-6 rounded-xl bg-destructive/10 border border-destructive/20 p-4 text-sm text-destructive text-left">
                    <p className="font-medium mb-1">Error</p>
                    <p>{agentError}</p>
                    <Button variant="outline" size="sm" className="mt-3" onClick={() => setAgentError(null)}>
                      Dismiss
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PROCESSING SCREEN */}
          {screen === 'processing' && (
            <ProcessingScreen currentStep={processingStep} />
          )}

          {/* RESULTS SCREEN */}
          {screen === 'results' && (
            <div className="flex-1 flex flex-col overflow-hidden">
              {/* Top bar */}
              <div className="px-6 py-4 border-b border-border bg-card/50 shrink-0">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-3">
                    <Badge variant="secondary" className="text-sm font-semibold px-3 py-1">
                      {cards.length} card{cards.length !== 1 ? 's' : ''} in {topics.length} topic{topics.length !== 1 ? 's' : ''}
                    </Badge>
                    {isStudyMode && (
                      <Button variant="ghost" size="sm" onClick={handleReset} className="text-xs text-muted-foreground">
                        <FiRotateCcw className="w-3 h-3 mr-1" />
                        New
                      </Button>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <Tabs value={mode} onValueChange={(v) => { setMode(v as 'preview' | 'study'); setCurrentCardIndex(0); setIsFlipped(false) }}>
                      <TabsList className="h-9">
                        <TabsTrigger value="preview" className="text-xs gap-1.5 px-3">
                          <BsTable className="w-3.5 h-3.5" />
                          Preview
                        </TabsTrigger>
                        <TabsTrigger value="study" className="text-xs gap-1.5 px-3">
                          <BsCardText className="w-3.5 h-3.5" />
                          Study
                        </TabsTrigger>
                      </TabsList>
                    </Tabs>
                  </div>
                </div>

                {/* Search + topic filters for preview mode */}
                {mode === 'preview' && (
                  <div className="mt-3 space-y-3">
                    <div className="relative max-w-sm">
                      <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        placeholder="Search cards..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-9 h-9 text-sm rounded-lg"
                      />
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        onClick={() => setActiveTopicFilter('All')}
                        className={cn("px-3 py-1.5 rounded-lg text-xs font-medium transition-all", activeTopicFilter === 'All' ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-muted text-muted-foreground hover:text-foreground')}
                      >
                        All
                      </button>
                      {topics.map(topic => (
                        <button
                          key={topic}
                          onClick={() => setActiveTopicFilter(topic)}
                          className={cn("px-3 py-1.5 rounded-lg text-xs font-medium transition-all", activeTopicFilter === topic ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-muted text-muted-foreground hover:text-foreground')}
                        >
                          {topic}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Study mode controls */}
                {mode === 'study' && (
                  <div className="mt-3 flex items-center gap-4 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Topic:</span>
                      <select
                        value={studyTopicFilter}
                        onChange={(e) => { setStudyTopicFilter(e.target.value); setCurrentCardIndex(0); setIsFlipped(false) }}
                        className="text-xs bg-muted border border-border rounded-lg px-2 py-1.5 text-foreground outline-none focus:ring-1 focus:ring-primary"
                      >
                        <option value="All">All Topics</option>
                        {topics.map(t => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <Button
                      variant={shuffled ? 'default' : 'outline'}
                      size="sm"
                      onClick={handleShuffle}
                      className="text-xs h-8"
                    >
                      <FiShuffle className="w-3.5 h-3.5 mr-1" />
                      Shuffle
                    </Button>
                    <div className="flex items-center gap-3 ml-auto text-xs text-muted-foreground">
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500 inline-block" /> {confidenceStats.easy} Easy</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-500 inline-block" /> {confidenceStats.medium} Med</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500 inline-block" /> {confidenceStats.hard} Hard</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Content area */}
              {mode === 'preview' ? (
                /* ======== PREVIEW TABLE ======== */
                <ScrollArea className="flex-1">
                  <div className="p-6">
                    {filteredCards.length === 0 ? (
                      <div className="text-center py-16 text-muted-foreground">
                        <FiSearch className="w-8 h-8 mx-auto mb-3 opacity-40" />
                        <p className="text-sm">No cards match your search or filter.</p>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-border overflow-hidden bg-card">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="bg-muted/50">
                              <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground w-10">#</th>
                              <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Front</th>
                              <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Back</th>
                              <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground w-20">Type</th>
                              <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground w-36">Topic</th>
                              <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground w-20">Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredCards.map((card, idx) => (
                              <tr key={card.id} className="border-t border-border hover:bg-muted/20 transition-colors animate-row-enter" style={{ animationDelay: `${Math.min(idx * 30, 300)}ms` }}>
                                <td className="px-4 py-3 text-xs text-muted-foreground font-mono">{idx + 1}</td>
                                <td className="px-4 py-3 max-w-[280px]">
                                  {editingCell?.cardId === card.id && editingCell?.field === 'front' ? (
                                    <InlineEdit value={card.front} onSave={(v) => handleSaveEdit(card.id, 'front', v)} onCancel={() => setEditingCell(null)} />
                                  ) : (
                                    <div className="flex items-start gap-1 group cursor-pointer" onClick={() => setEditingCell({ cardId: card.id, field: 'front' })}>
                                      <p className="text-sm text-foreground leading-relaxed line-clamp-3">{card.front}</p>
                                      <FiEdit3 className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0 mt-0.5" />
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3 max-w-[280px]">
                                  {editingCell?.cardId === card.id && editingCell?.field === 'back' ? (
                                    <InlineEdit value={card.back} onSave={(v) => handleSaveEdit(card.id, 'back', v)} onCancel={() => setEditingCell(null)} />
                                  ) : (
                                    <div className="flex items-start gap-1 group cursor-pointer" onClick={() => setEditingCell({ cardId: card.id, field: 'back' })}>
                                      <p className="text-sm text-muted-foreground leading-relaxed line-clamp-3">{card.back}</p>
                                      <FiEdit3 className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0 mt-0.5" />
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  <Badge variant={card.card_type === 'Cloze' ? 'default' : 'secondary'} className={cn("text-[10px]", card.card_type === 'Cloze' ? 'bg-accent text-accent-foreground' : '')}>
                                    {card.card_type}
                                  </Badge>
                                </td>
                                <td className="px-4 py-3">
                                  <span className="text-xs text-muted-foreground truncate block max-w-[120px]">{card.topic}</span>
                                </td>
                                <td className="px-4 py-3 text-right">
                                  {deleteConfirm === card.id ? (
                                    <div className="flex items-center justify-end gap-1">
                                      <button onClick={() => handleDeleteCard(card.id)} className="p-1 rounded text-destructive hover:bg-destructive/10 transition-colors" title="Confirm delete">
                                        <FiCheck className="w-3.5 h-3.5" />
                                      </button>
                                      <button onClick={() => setDeleteConfirm(null)} className="p-1 rounded text-muted-foreground hover:bg-muted transition-colors" title="Cancel">
                                        <FiX className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    <button onClick={() => setDeleteConfirm(card.id)} className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors" title="Delete card">
                                      <FiTrash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </ScrollArea>
              ) : (
                /* ======== STUDY MODE ======== */
                <div className="flex-1 flex flex-col items-center justify-center p-8 overflow-y-auto">
                  {studyCards.length === 0 ? (
                    <div className="text-center text-muted-foreground">
                      <BsCardText className="w-8 h-8 mx-auto mb-3 opacity-40" />
                      <p className="text-sm">No cards to study in this topic.</p>
                    </div>
                  ) : (
                    <>
                      {/* Card counter */}
                      <p className="text-sm text-muted-foreground mb-4 font-medium">
                        Card {Math.min(currentCardIndex + 1, studyCards.length)} of {studyCards.length}
                      </p>

                      {/* Progress bar */}
                      <div className="w-full max-w-2xl mb-8">
                        <Progress value={((currentCardIndex + 1) / studyCards.length) * 100} className="h-1.5" />
                      </div>

                      {/* Flip Card */}
                      {studyCards[currentCardIndex] && (
                        <FlipCard
                          card={studyCards[currentCardIndex]}
                          isFlipped={isFlipped}
                          onFlip={() => setIsFlipped(f => !f)}
                        />
                      )}

                      {/* Confidence buttons (only visible after flip) */}
                      <div className={cn("mt-8 flex items-center gap-3 transition-all duration-300", isFlipped ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none')}>
                        <span className="text-xs text-muted-foreground mr-2">How well did you know this?</span>
                        <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white text-xs rounded-lg px-4" onClick={() => handleConfidence('Easy')}>
                          Easy
                        </Button>
                        <Button size="sm" className="bg-yellow-500 hover:bg-yellow-600 text-white text-xs rounded-lg px-4" onClick={() => handleConfidence('Medium')}>
                          Medium
                        </Button>
                        <Button size="sm" className="bg-red-500 hover:bg-red-600 text-white text-xs rounded-lg px-4" onClick={() => handleConfidence('Hard')}>
                          Hard
                        </Button>
                      </div>

                      {/* Navigation arrows */}
                      <div className="mt-8 flex items-center gap-6">
                        <Button variant="outline" size="sm" onClick={() => navigateCard('prev')} className="rounded-xl h-10 w-10 p-0">
                          <FiChevronLeft className="w-5 h-5" />
                        </Button>
                        <span className="text-xs text-muted-foreground">Arrow keys to navigate, space to flip</span>
                        <Button variant="outline" size="sm" onClick={() => navigateCard('next')} className="rounded-xl h-10 w-10 p-0">
                          <FiChevronRight className="w-5 h-5" />
                        </Button>
                      </div>

                      {/* Current card confidence indicator */}
                      {studyCards[currentCardIndex]?.confidence && (
                        <div className="mt-4">
                          <Badge variant="outline" className={cn("text-xs", studyCards[currentCardIndex].confidence === 'Easy' ? 'border-green-500 text-green-600' : studyCards[currentCardIndex].confidence === 'Medium' ? 'border-yellow-500 text-yellow-600' : 'border-red-500 text-red-600')}>
                            Rated: {studyCards[currentCardIndex].confidence}
                          </Badge>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </ErrorBoundary>
  )
}
