import { useState, useCallback } from 'react'

export interface NovelProject {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  genre?: string
  chapterCount?: number
}

const PROJECTS_KEY = 'novel_projects'
const ACTIVE_KEY = 'novel_active_project'

function loadProjects(): NovelProject[] {
  try {
    return JSON.parse(localStorage.getItem(PROJECTS_KEY) ?? '[]')
  } catch {
    return []
  }
}

function saveProjects(projects: NovelProject[]) {
  localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects))
}

function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

export function getActiveProjectId(): string {
  return localStorage.getItem(ACTIVE_KEY) ?? ''
}

export function setActiveProjectId(id: string) {
  localStorage.setItem(ACTIVE_KEY, id)
  localStorage.setItem('novel_test_passkey', id)
}

export function useNovels() {
  const [projects, setProjects] = useState<NovelProject[]>(loadProjects)
  const [activeId, setActiveIdState] = useState<string>(getActiveProjectId)

  const refresh = useCallback(() => {
    setProjects(loadProjects())
  }, [])

  const createProject = useCallback((name: string): NovelProject => {
    const now = new Date().toISOString()
    const project: NovelProject = { id: genId(), name, createdAt: now, updatedAt: now }
    const all = [project, ...loadProjects()]
    saveProjects(all)
    setActiveProjectId(project.id)
    setProjects(all)
    setActiveIdState(project.id)
    return project
  }, [])

  const switchProject = useCallback((id: string) => {
    setActiveProjectId(id)
    setActiveIdState(id)
    // 触发页面重载以重新加载 store 数据
    window.location.reload()
  }, [])

  const renameProject = useCallback((id: string, name: string) => {
    const all = loadProjects().map(p => p.id === id ? { ...p, name, updatedAt: new Date().toISOString() } : p)
    saveProjects(all)
    setProjects(all)
  }, [])

  const deleteProject = useCallback((id: string) => {
    const all = loadProjects().filter(p => p.id !== id)
    saveProjects(all)
    // 清除该项目的 localStorage 数据
    localStorage.removeItem(`novel_factory_progress_${id}`)
    // 如果删除的是当前项目，切换到第一个或创建新项目
    if (getActiveProjectId() === id) {
      if (all.length > 0) {
        setActiveProjectId(all[0].id)
        setActiveIdState(all[0].id)
        window.location.reload()
      } else {
        // 没有项目了，创建一个默认的
        const now = new Date().toISOString()
        const defaultProject: NovelProject = { id: genId(), name: '新建小说', createdAt: now, updatedAt: now }
        saveProjects([defaultProject])
        setActiveProjectId(defaultProject.id)
        setActiveIdState(defaultProject.id)
        window.location.reload()
      }
    } else {
      setProjects(all)
    }
  }, [])

  return { projects, activeId, createProject, switchProject, renameProject, deleteProject, refresh }
}
