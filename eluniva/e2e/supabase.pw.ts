import { test, expect } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { randomBytes } from 'node:crypto'
import smoke from './app-smoke.cjs'
const { button, tab, steps, meals, signOut } = smoke
const url = process.env.VITE_SUPABASE_URL!
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!
const secret = process.env.ELUNIVA_LOCAL_AUTH_ADMIN_KEY!
const accountA = { id: '11111111-1111-4111-8111-111111111111', email: 'alex@example.invalid', password: randomBytes(24).toString('hex') }
const accountB = { id: '22222222-2222-4222-8222-222222222222', email: 'sam@example.invalid', password: randomBytes(24).toString('hex') }
const settings = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
test('loopback Supabase: real sign-in, writes, reload, sign-out and cross-account denial', async ({ page }) => {
  if (!url || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname) || !key?.startsWith('sb_publishable_') || !secret) throw new Error('This test requires a disposable local Supabase stack.')
  const admin = createClient(url, secret, settings)
  for (const account of [accountA, accountB]) {
    const { error } = await admin.auth.admin.updateUserById(account.id, { password: account.password })
    if (error) throw new Error('Could not initialize a local fixture session: '+error.code)
  }
  const open = async (a: typeof accountA) => {
    await page.getByLabel('Synthetic email').fill(a.email)
    await page.getByLabel('Development password').fill(a.password)
    await button(page, 'Sign in').click()
    await expect(page.getByText('Local Supabase', { exact:false })).toBeVisible()
  }
  await page.goto('/')
  await open(accountA)
  await button(page, 'View today’s workout').click()
  await button(page, 'Begin workout').click()
  await button(page, 'Finish workout').click()
  await expect(page.getByText('Workout record saved.',{ exact:true })).toBeVisible()
  await tab(page,'Home')
  await steps(page,'3217')
  await meals(page)
  await page.reload()
  await tab(page,'Progress')
  await expect(page.locator('main')).toContainText(/1 completed/)
  await expect(page.locator('main')).toContainText(/3,?217/)
  const a=createClient(url,key,settings), b=createClient(url,key,settings), anon=createClient(url,key,settings)
  expect((await a.auth.signInWithPassword(accountA)).error).toBeNull()
  expect((await b.auth.signInWithPassword(accountB)).error).toBeNull()
  const { data: owned, error: ownError }=await a.from('steps_logs').select('id,steps').eq('local_date','2026-12-07').single()
  expect(ownError).toBeNull()
  expect(owned?.steps).toBe(3217)
  expect((await b.from('steps_logs').select('id').eq('id',owned!.id)).data).toEqual([])
  expect((await b.from('steps_logs').update({steps:100}).eq('id',owned!.id).select('id')).data).toEqual([])
  expect((await anon.from('steps_logs').select('id')).error).not.toBeNull()
  const path=accountA.id+'/test-export.json'
  expect((await a.storage.from('private-exports').upload(path,new Blob(['{}'],{type:'application/json'}))).error).toBeNull()
  expect((await b.storage.from('private-exports').download(path)).error).not.toBeNull()
  expect((await a.storage.from('private-exports').download(path)).error).toBeNull()
  await signOut(page,'Sign in')
  await open(accountB)
  await tab(page,'Home')
  await expect(page.locator('main')).not.toContainText(/3,?217/)
  await signOut(page,'Sign in')
})
