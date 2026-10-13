import { useState } from 'react'

export type MinigameProps = {
  totalMoney: number
  setTotalMoney: (value: number) => void
  syncProgress: () => Promise<boolean>
  onClose: () => void
}

const numberFormat = new Intl.NumberFormat('en-US')

export const money = (amount: number) => `฿${numberFormat.format(amount)}`

export function useWager({ totalMoney, syncProgress }: Pick<MinigameProps, 'totalMoney' | 'syncProgress'>) {
  const [percent, setPercent] = useState(1)
  const amount = Math.floor(totalMoney * (percent / 100))

  async function ensurePlaceable() {
    if (amount <= 0) throw new Error('Bet amount must be greater than zero')
    if (!(await syncProgress())) throw new Error('Could not sync collected money. Try again in a moment.')
  }

  return { percent, setPercent, amount, ensurePlaceable }
}

export type Wager = ReturnType<typeof useWager>
