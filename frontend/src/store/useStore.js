import { create } from 'zustand'
import { persist } from 'zustand/middleware'

const useStore = create(
  persist(
    (set) => ({

      // ── Theme ───────────────────────────────────────────
      darkMode: true,  // default to dark
      toggleDarkMode: () => set((state) => ({ darkMode: !state.darkMode })),

      // ── Active resume ───────────────────────────────────
      activeResume: null,
      setActiveResume: (resume) => set({ activeResume: resume }),

      // ── Uploaded resumes list ───────────────────────────
      resumes: [],
      setResumes: (resumes) => set({ resumes }),
      addResume: (resume) => set((state) => ({
        resumes: [...state.resumes, resume]
      })),
      removeResume: (id) => set((state) => ({
        resumes: state.resumes.filter(r => r.id !== id)
      })),

      // ── Matched jobs ────────────────────────────────────
      matchedJobs: [],
      setMatchedJobs: (jobs) => set({ matchedJobs: jobs }),

      // ── Approved jobs queue ─────────────────────────────
      approvedJobs: [],
      approveJob: (job) => set((state) => ({
        approvedJobs: [...state.approvedJobs, job]
      })),
      skipJob: (jobId) => set((state) => ({
        matchedJobs: state.matchedJobs.filter(j => j.id !== jobId)
      })),

      // ── Application tracker ─────────────────────────────
      applications: [],
      setApplications: (apps) => set({ applications: apps }),
      addApplication: (app) => set((state) => ({
        applications: [app, ...state.applications]
      })),

      // ── Search settings ─────────────────────────────────
      searchSettings: {
        queries: ['Machine Learning Engineer', 'AI Engineer'],
        location: 'Hyderabad',
        jobsPerSite: 20,
        minScore: 0.60,
        maxPerDay: 5,
        enabledSites: {
          naukri: true,
          linkedin: true,
          indeed: true,
          bayt: false,
          wellfound: false,
          cutshort: true,
          instahyre: true,
          naukrigulf: false,
          internshala: true,
          hirect: false,
        }
      },
      updateSearchSettings: (settings) => set((state) => ({
        searchSettings: { ...state.searchSettings, ...settings }
      })),

      // ── Scraping progress (WebSocket) ───────────────────
      scrapingActive: false,
      scrapingProgress: { site: '', done: 0, total: 0, status: '' },
      setScrapingActive: (val) => set({ scrapingActive: val }),
      setScrapingProgress: (progress) => set({ scrapingProgress: progress }),

    }),
    {
      name: 'ai-job-agent-store',   // localStorage key
      partialize: (state) => ({     // only persist these fields
        darkMode: state.darkMode,
        activeResume: state.activeResume,
        searchSettings: state.searchSettings,
        applications: state.applications,
      }),
    }
  )
)

export default useStore