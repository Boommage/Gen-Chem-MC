import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Study from './Study'
vi.mock('../features/auth/useAuth', () => ({ useAuth: () => ({
  state: { status: 'authenticated', user: { id: 'study-test-owner', email: null } },
  getAccessToken: testToken, signOut: testSignOut,
}) }))
const { testToken, testSignOut } = vi.hoisted(() => ({ testToken: async () => null, testSignOut: async () => {} }))

afterEach(cleanup)

describe('Study timer setup', () => {
  it('shows defaults and previews the preset or custom schedule', () => {
    render(<Study />)

    for (const minutes of [25, 45, 60, 90]) {
      expect(screen.getByRole('button', { name: `${minutes} min` })).toBeDefined()
    }
    expect(screen.getByLabelText('Focus (minutes)')).toHaveProperty('value', '25')
    expect(screen.getByLabelText('Break (minutes)')).toHaveProperty('value', '5')

    fireEvent.click(screen.getByRole('button', { name: '45 min' }))
    const periods = within(screen.getByRole('list', { name: 'Scheduled periods' }))
    expect(periods.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Focus25 min', 'Break5 min', 'Focus15 min',
    ])

    fireEvent.change(screen.getByLabelText('Total (minutes)'), { target: { value: '24' } })
    fireEvent.change(screen.getByLabelText('Focus (minutes)'), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('Break (minutes)'), { target: { value: '2' } })
    expect(screen.getAllByRole('status').find(node => node.textContent?.includes('minutes total'))?.textContent).toBe('24 minutes total')
    expect(periods.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Focus10 min', 'Break2 min', 'Focus12 min',
    ])
  })

  it('identifies invalid fields and removes the obsolete preview until corrected', () => {
    render(<Study />)
    fireEvent.click(screen.getByRole('button', { name: '60 min' }))
    const total = screen.getByLabelText('Total (minutes)')
    const focus = screen.getByLabelText('Focus (minutes)')
    const breakLength = screen.getByLabelText('Break (minutes)')

    fireEvent.change(total, { target: { value: '181' } })
    expect(total.getAttribute('aria-invalid')).toBe('true')
    expect(screen.queryByRole('list', { name: 'Scheduled periods' })).toBeNull()

    fireEvent.change(total, { target: { value: '180' } })
    fireEvent.change(focus, { target: { value: '2.5' } })
    fireEvent.change(breakLength, { target: { value: '0' } })
    expect(focus.getAttribute('aria-invalid')).toBe('true')
    expect(breakLength.getAttribute('aria-invalid')).toBe('true')
    expect(screen.queryByRole('list', { name: 'Scheduled periods' })).toBeNull()

    fireEvent.change(focus, { target: { value: '25' } })
    fireEvent.change(breakLength, { target: { value: '5' } })
    expect(screen.getAllByRole('status').find(node => node.textContent?.includes('minutes total'))?.textContent).toBe('180 minutes total')
  })
})
