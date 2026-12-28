export type ShopperPersonality = 'regular' | 'impatient' | 'careful' | 'random' | 'family' | 'elderly' | 'premium' | 'budget'
export type ShopperAgeGroup = 'adult' | 'teen' | 'elderly' | 'parent'
export type ShopperProfile = {
  personality: ShopperPersonality
  ageGroup: ShopperAgeGroup
  walkSpeed: number
  minItems: number
  maxItems: number
  browseSeconds: number
  returnChance: number
  queueLimit: number
  preferredCategory: string
  hasChild: boolean
}

const personalities: ShopperPersonality[] = ['regular', 'impatient', 'careful', 'random', 'family', 'elderly', 'premium', 'budget']
const categories = ['Pantry', 'Drinks', 'Chilled', 'Produce', 'Snacks', 'Bakery', 'Books', 'Household', 'Personal Care', 'Accessories']

export const createShopperProfile = (random: () => number = Math.random): ShopperProfile => {
  const personality = personalities[Math.min(personalities.length - 1, Math.floor(random() * personalities.length))]
  const ageGroup: ShopperAgeGroup = personality === 'elderly' ? 'elderly' : personality === 'family' ? 'parent' : personality === 'random' && random() < .5 ? 'teen' : 'adult'
  const defaults = { ageGroup, hasChild: personality === 'family', preferredCategory: categories[Math.floor(random() * categories.length)] }
  switch (personality) {
    case 'impatient': return { personality, ...defaults, walkSpeed: 2.2, minItems: 1, maxItems: 3, browseSeconds: .55, returnChance: .04, queueLimit: 2 }
    case 'careful': return { personality, ...defaults, walkSpeed: 1.25, minItems: 2, maxItems: 4, browseSeconds: 2.1, returnChance: .19, queueLimit: 5 }
    case 'random': return { personality, ...defaults, walkSpeed: 1.55, minItems: 2, maxItems: 5, browseSeconds: 1.15, returnChance: .12, queueLimit: 4 }
    case 'family': return { personality, ...defaults, walkSpeed: 1.3, minItems: 4, maxItems: 6, browseSeconds: 1.25, returnChance: .08, queueLimit: 5 }
    case 'elderly': return { personality, ...defaults, walkSpeed: .86, minItems: 1, maxItems: 3, browseSeconds: 1.8, returnChance: .1, queueLimit: 5 }
    case 'premium': return { personality, ...defaults, walkSpeed: 1.45, minItems: 2, maxItems: 4, browseSeconds: 1.1, returnChance: .05, queueLimit: 4 }
    case 'budget': return { personality, ...defaults, walkSpeed: 1.35, minItems: 2, maxItems: 4, browseSeconds: 1.8, returnChance: .16, queueLimit: 5 }
    default: return { personality, ...defaults, walkSpeed: 1.5, minItems: 2, maxItems: 4, browseSeconds: .9, returnChance: .08, queueLimit: 4 }
  }
}

export const shopperItemCount = (profile: ShopperProfile, candidateCount: number, random: () => number = Math.random): number => {
  if (candidateCount <= 0) return 0
  const desired = profile.minItems + Math.floor(random() * (profile.maxItems - profile.minItems + 1))
  return Math.min(candidateCount, desired)
}

export const scoreProductForShopper = (profile: ShopperProfile, retailPrice: number, basePrice: number, tier: string, preferredCategory: boolean, randomValue: number): number => {
  let score = randomValue
  if (preferredCategory) score += profile.personality === 'random' ? .35 : .8
  if (tier === 'loss') score += profile.personality === 'budget' || profile.personality === 'careful' ? 1.2 : .25
  if (tier === 'profit') score -= profile.personality === 'budget' || profile.personality === 'careful' ? .65 : 0
  if (profile.personality === 'budget') score += Math.max(-1, Math.min(1.5, (basePrice - retailPrice) / Math.max(1, basePrice) * 1.8))
  if (profile.personality === 'premium') score += Math.max(-.5, Math.min(1.4, (retailPrice - basePrice) / Math.max(1, basePrice) * 1.1))
  return score
}
