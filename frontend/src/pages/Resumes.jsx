import { useState, useEffect, useCallback } from 'react'
import { useDropzone } from 'react-dropzone'
import {
  Upload, FileText, Trash2, CheckCircle,
  AlertCircle, Clock, Brain, ChevronRight, Star
} from 'lucide-react'
import useStore from '../store/useStore'
import { resumesApi } from '../api'
import { useWebSocket } from '../hooks/useWebSocket'

const DOMAIN_COLORS = [
  'bg-indigo-500/10 text-indigo-400',
  'bg-teal-500/10 text-teal-400',
  'bg-purple-500/10 text-purple-400',
  'bg-orange-500/10 text-orange-400',
]

function UploadZone({ onDrop, disabled }) {
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'application/pdf': ['.pdf'] },
    multiple: true,
    disabled,
  })
  return (
    <div
      {...getRootProps()}
      className={`
        border-2 border-dashed rounded-xl p-10
        flex flex-col items-center justify-center gap-3
        cursor-pointer transition-all duration-150 text-center
        ${isDragActive
          ? 'border-[var(--brand)] bg-[var(--brand)]/5'
          : 'border-[var(--border)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-2)]'
        }
        ${disabled ? 'opacity-50 pointer-events-none' : ''}
      `}
    >
      <input {...getInputProps()} />
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${isDragActive ? 'bg-[var(--brand)]/10' : 'bg-[var(--surface-2)]'}`}>
        <Upload size={20} className={isDragActive ? 'text-[var(--brand)]' : 'text-[var(--text-tertiary)]'} />
      </div>
      <div>
        <p className="text-sm font-medium text-[var(--text-primary)]">
          {isDragActive ? 'Drop your resume here' : 'Drag and drop your resume'}
        </p>
        <p className="text-xs text-[var(--text-tertiary)] mt-1">PDF files only · Multiple resumes supported</p>
      </div>
      <button className="btn-secondary text-xs" type="button">Browse files</button>
    </div>
  )
}

function ParseStatusBadge({ status }) {
  if (status === 'done') return (
    <span className="flex items-center gap-1 text-xs text-green-500"><CheckCircle size={11} /> Parsed</span>
  )
  if (status === 'pending' || status === 'parsing') return (
    <span className="flex items-center gap-1 text-xs text-yellow-500"><Clock size={11} className="animate-spin" /> Parsing...</span>
  )
  return (
    <span className="flex items-center gap-1 text-xs text-red-500"><AlertCircle size={11} /> Failed</span>
  )
}

function ResumeCard({ resume, isActive, onSetActive, onDelete }) {
  return (
    <div className={`
      card p-5 flex flex-col gap-4 relative transition-all duration-150
      ${isActive ? 'border-[var(--brand)]/50 shadow-[0_0_0_1px_var(--brand)]' : 'hover:border-[var(--border-hover)]'}
    `}>
      {isActive && (
        <div className="absolute top-3 right-3">
          <span className="badge badge-brand"><Star size={9} fill="currentColor" /> Active</span>
        </div>
      )}

      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-[var(--brand)]/10 flex items-center justify-center shrink-0">
          <FileText size={18} className="text-[var(--brand)]" />
        </div>
        <div className="flex-1 min-w-0 pr-8">
          <p className="text-sm font-medium text-[var(--text-primary)] truncate">{resume.name}</p>
          <div className="flex items-center gap-2 mt-1">
            <ParseStatusBadge status={resume.parseStatus} />
            {resume.size && <>
              <span className="text-[var(--text-tertiary)] text-xs">·</span>
              <span className="text-xs text-[var(--text-tertiary)]">{resume.size}</span>
            </>}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="bg-[var(--surface-2)] rounded-lg p-3">
          <div className="flex items-center gap-1.5 mb-1">
            <Brain size={12} className="text-[var(--text-tertiary)]" />
            <span className="text-xs text-[var(--text-tertiary)]">Skills</span>
          </div>
          <p className="text-lg font-semibold text-[var(--text-primary)]">{resume.skillsCount}</p>
        </div>
        <div className="bg-[var(--surface-2)] rounded-lg p-3">
          <div className="flex items-center gap-1.5 mb-1">
            <Clock size={12} className="text-[var(--text-tertiary)]" />
            <span className="text-xs text-[var(--text-tertiary)]">Experience</span>
          </div>
          <p className="text-lg font-semibold text-[var(--text-primary)]">
            {resume.experience} <span className="text-xs font-normal text-[var(--text-secondary)]">yrs</span>
          </p>
        </div>
      </div>

      {resume.domains.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {resume.domains.slice(0, 4).map((domain, i) => (
            <span key={domain} className={`badge text-xs ${DOMAIN_COLORS[i % DOMAIN_COLORS.length]}`}>
              {domain}
            </span>
          ))}
        </div>
      )}

      <p className="text-xs text-[var(--text-tertiary)]">Uploaded {resume.uploadedAt}</p>

      <div className="flex gap-2 pt-1 border-t border-[var(--border)]">
        {!isActive ? (
          <button onClick={() => onSetActive(resume)} className="btn-primary flex-1 justify-center text-xs">
            <CheckCircle size={13} />
            Set active
          </button>
        ) : (
          <div className="flex-1 flex items-center justify-center gap-1.5 text-xs text-green-500 font-medium">
            <CheckCircle size={13} />
            Currently active
          </div>
        )}
        <button onClick={() => onDelete(resume.id)} className="btn-ghost text-red-500 hover:bg-red-500/10 px-3">
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  )
}

export default function Resumes() {
  const { activeResume, setActiveResume } = useStore()
  const { on } = useWebSocket()

  const [resumes, setResumes] = useState([])
  const [uploading, setUploading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [notification, setNotification] = useState(null)

  const notify = (message, type = 'success') => {
    setNotification({ message, type })
    setTimeout(() => setNotification(null), 3000)
  }

  // Load resumes from backend on mount
  useEffect(() => {
    resumesApi.list()
      .then(list => {
        setResumes(list)
        // Sync active resume with store
        const active = list.find(r => r.active)
        if (active) setActiveResume(active)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [setActiveResume])

  // Poll for parse status on pending resumes
  useEffect(() => {
    const hasPending = resumes.some(r => r.parseStatus === 'pending' || r.parseStatus === 'parsing')
    if (!hasPending) return
    const t = setTimeout(() => {
      resumesApi.list().then(list => {
        setResumes(list)
        const active = list.find(r => r.active)
        if (active) setActiveResume(active)
      }).catch(() => {})
    }, 3000)
    return () => clearTimeout(t)
  }, [resumes, setActiveResume])

  const handleDrop = useCallback(async (acceptedFiles) => {
    if (acceptedFiles.length === 0) return
    setUploading(true)

    for (const file of acceptedFiles) {
      try {
        const uploaded = await resumesApi.upload(file)
        setResumes(prev => [...prev, uploaded])
        // First resume auto-becomes active
        if (resumes.length === 0) setActiveResume(uploaded)
      } catch (err) {
        notify(`Failed to upload ${file.name}`, 'error')
      }
    }

    setUploading(false)
    notify(`${acceptedFiles.length} resume${acceptedFiles.length > 1 ? 's' : ''} uploaded — parsing in progress`)
  }, [resumes.length, setActiveResume])

  const handleSetActive = async (resume) => {
    try {
      await resumesApi.activate(resume.id)
      setResumes(prev => prev.map(r => ({ ...r, active: r.id === resume.id })))
      setActiveResume({ ...resume, active: true })
      notify(`"${resume.name}" set as active resume`)
    } catch {
      notify('Failed to set active resume', 'error')
    }
  }

  const handleDelete = async (id) => {
    try {
      await resumesApi.remove(id)
      setResumes(prev => prev.filter(r => r.id !== id))
      if (activeResume?.id === id) setActiveResume(null)
      notify('Resume deleted', 'warning')
    } catch {
      notify('Failed to delete resume', 'error')
    }
  }

  return (
    <div className="page-container max-w-5xl">
      <div className="page-header flex items-start justify-between">
        <div>
          <h1 className="page-title">Resumes</h1>
          <p className="page-subtitle">
            {resumes.length} resume{resumes.length !== 1 ? 's' : ''} · Select one to use for job matching
          </p>
        </div>
      </div>

      {notification && (
        <div className={`
          fixed top-5 right-5 z-50 px-4 py-3 rounded-xl
          flex items-center gap-3 text-sm font-medium
          shadow-xl animate-fade-in
          ${notification.type === 'success'
            ? 'bg-green-500/10 border border-green-500/20 text-green-500'
            : notification.type === 'warning'
            ? 'bg-yellow-500/10 border border-yellow-500/20 text-yellow-500'
            : 'bg-red-500/10 border border-red-500/20 text-red-500'
          }
        `}>
          <CheckCircle size={15} />
          {notification.message}
        </div>
      )}

      <div className="mb-6">
        <UploadZone onDrop={handleDrop} disabled={uploading} />
        {uploading && (
          <div className="mt-3 flex items-center gap-2 text-sm text-[var(--text-secondary)]">
            <div className="w-4 h-4 border-2 border-[var(--brand)] border-t-transparent rounded-full animate-spin" />
            Uploading and parsing your resume...
          </div>
        )}
      </div>

      <div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-4 flex items-center gap-2">
          <FileText size={15} className="text-[var(--text-tertiary)]" />
          Your resumes
          <span className="badge badge-info ml-1">{resumes.length}</span>
        </h2>

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)] py-8 justify-center">
            <div className="w-4 h-4 border-2 border-[var(--brand)] border-t-transparent rounded-full animate-spin" />
            Loading resumes...
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {resumes.length === 0 ? (
              <div className="col-span-full text-center py-16">
                <div className="w-14 h-14 rounded-2xl bg-[var(--surface-2)] flex items-center justify-center mx-auto mb-4">
                  <FileText size={24} className="text-[var(--text-tertiary)]" />
                </div>
                <p className="text-sm font-medium text-[var(--text-primary)] mb-1">No resumes yet</p>
                <p className="text-xs text-[var(--text-tertiary)]">Upload your first resume to get started</p>
              </div>
            ) : (
              resumes.map(resume => (
                <ResumeCard
                  key={resume.id}
                  resume={resume}
                  isActive={activeResume?.id === resume.id}
                  onSetActive={handleSetActive}
                  onDelete={handleDelete}
                />
              ))
            )}
          </div>
        )}
      </div>

      {resumes.length > 0 && !activeResume && (
        <div className="mt-6 p-4 rounded-xl bg-[var(--brand)]/5 border border-[var(--brand)]/20 flex items-center gap-3">
          <AlertCircle size={16} className="text-[var(--brand)] shrink-0" />
          <p className="text-sm text-[var(--text-secondary)]">
            Set an active resume to start matching jobs.
          </p>
          <ChevronRight size={14} className="text-[var(--text-tertiary)] shrink-0" />
        </div>
      )}
    </div>
  )
}