import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { AuthContext, type AuthStatus, type AuthValue } from './context'
import { idToEmail } from './loginId'
import {
  MSG_DISABLED,
  MSG_NETWORK,
  MSG_NO_PROFILE,
  MSG_PROFILE_LOAD,
  isNetworkError,
  signInErrorMessage,
} from './messages'
import type { Profile } from './types'

interface State {
  status: AuthStatus
  user: User | null
  profile: Profile | null
  officeIds: string[]
  message: string | null
  manualSignOut?: boolean
}

const SIGNED_OUT: State = { status: 'signedOut', user: null, profile: null, officeIds: [], message: null }

type LoadResult = { ok: true } | { ok: false; message: string }

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ ...SIGNED_OUT, status: 'loading' })
  // กันโหลดข้อมูลบัญชีซ้ำ (เช่น ตอน token ต่ออายุ หรือ event ซ้ำ)
  const loaded = useRef<{ userId: string; promise: Promise<LoadResult> } | null>(null)

  const loadProfile = useCallback(async (user: User): Promise<LoadResult> => {
    const client = supabase
    if (!client) return { ok: false, message: MSG_NETWORK }

    const { data: profile, error } = await client
      .from('profiles')
      .select('id, username, display_name, role, all_offices, active')
      .eq('id', user.id)
      .maybeSingle<Profile>()

    if (error) {
      loaded.current = null
      setState({ status: 'error', user, profile: null, officeIds: [], message: MSG_PROFILE_LOAD })
      return { ok: false, message: isNetworkError(error) ? MSG_NETWORK : MSG_PROFILE_LOAD }
    }

    if (!profile || !profile.active) {
      const message = profile ? MSG_DISABLED : MSG_NO_PROFILE
      loaded.current = null
      await client.auth.signOut({ scope: 'local' })
      setState({ ...SIGNED_OUT, message })
      return { ok: false, message }
    }

    const { data: offices, error: offErr } = await client
      .from('profile_offices')
      .select('office_id')
      .eq('user_id', user.id)

    if (offErr) {
      loaded.current = null
      setState({ status: 'error', user, profile: null, officeIds: [], message: MSG_PROFILE_LOAD })
      return { ok: false, message: isNetworkError(offErr) ? MSG_NETWORK : MSG_PROFILE_LOAD }
    }

    setState({
      status: 'signedIn',
      user,
      profile,
      officeIds: (offices ?? []).map((o: { office_id: string }) => o.office_id),
      message: null,
    })
    return { ok: true }
  }, [])

  /** โหลดข้อมูลบัญชีของ user นี้ (ถ้ากำลังโหลด/โหลดแล้วสำหรับ user เดิม จะใช้ผลเดิม) */
  const ensureProfile = useCallback(
    (user: User): Promise<LoadResult> => {
      if (loaded.current?.userId === user.id) return loaded.current.promise
      const promise = loadProfile(user)
      loaded.current = { userId: user.id, promise }
      return promise
    },
    [loadProfile],
  )

  const applySession = useCallback(
    (session: Session | null) => {
      if (!session) {
        loaded.current = null
        // เก็บข้อความเดิมไว้ (เช่น "บัญชีถูกปิด") เพื่อแสดงในหน้าเข้าสู่ระบบ
        setState((s) => ({
          ...SIGNED_OUT,
          message: s.status === 'signedIn' ? null : s.message,
          manualSignOut: s.manualSignOut,
        }))
        return
      }
      void ensureProfile(session.user)
    },
    [ensureProfile],
  )

  useEffect(() => {
    const client = supabase
    if (!client) {
      setState(SIGNED_OUT)
      return
    }
    let cancelled = false
    client.auth.getSession().then(({ data }) => {
      if (!cancelled) applySession(data.session)
    })
    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      // เลื่อนออกไปก่อนเรียก Supabase ต่อ (คำแนะนำของ supabase-js เพื่อกันค้าง)
      setTimeout(() => {
        if (!cancelled) applySession(session)
      }, 0)
    })
    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
  }, [applySession])

  const signIn = useCallback(
    async (id: string, password: string): Promise<string | null> => {
      const client = supabase
      if (!client) return MSG_NETWORK
      try {
        const { data, error } = await client.auth.signInWithPassword({ email: idToEmail(id), password })
        if (error || !data.user) return signInErrorMessage(error)
        const res = await ensureProfile(data.user)
        return res.ok ? null : res.message
      } catch (err) {
        return signInErrorMessage(err)
      }
    },
    [ensureProfile],
  )

  const signOut = useCallback(async () => {
    loaded.current = null
    setState({ ...SIGNED_OUT, manualSignOut: true })
    try {
      await supabase?.auth.signOut()
    } catch {
      // ถ้าออฟไลน์ ให้ลบ session ในเครื่องอย่างเดียว
      await supabase?.auth.signOut({ scope: 'local' }).catch(() => undefined)
    }
  }, [])

  const retry = useCallback(() => {
    const user = state.user
    if (!user) return
    loaded.current = null
    setState((s) => ({ ...s, status: 'loading', message: null }))
    void ensureProfile(user)
  }, [state.user, ensureProfile])

  const clearMessage = useCallback(() => setState((s) => (s.message ? { ...s, message: null } : s)), [])

  const value = useMemo<AuthValue>(() => {
    const role = state.profile?.role ?? null
    const isAdmin = role === 'admin' || role === 'super'
    return {
      status: state.status,
      user: state.user,
      profile: state.profile,
      role,
      isAdmin,
      isSuper: role === 'super',
      officeIds: state.officeIds,
      message: state.message,
      manualSignOut: state.status === 'signedOut' && Boolean(state.manualSignOut),
      canEditOffice: (officeId: string) => {
        if (!state.profile?.active) return false
        if (isAdmin) return true
        if (role !== 'staff') return false
        return state.profile.all_offices || state.officeIds.includes(officeId)
      },
      signIn,
      signOut,
      retry,
      clearMessage,
    }
  }, [state, signIn, signOut, retry, clearMessage])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
