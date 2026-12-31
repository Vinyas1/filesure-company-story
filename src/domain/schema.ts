import { z } from 'zod'

const nonBlank = z.string().refine((value) => value.trim().length > 0, 'Expected non-blank text')
const count = z.number().int().nonnegative()
export const envelopeSchema = z.object({
  company: nonBlank,
  note: z.string().optional(),
  filings: z.array(z.unknown()),
})

const common = {
  id: nonBlank,
  filed: z.unknown(),
  financial_year: z.unknown(),
  note: z.string().optional(),
}

const loan = { ...common, lender: nonBlank, amount_inr: z.unknown() }

// Interpret date, FY and money independently so an invalid field can leave
// other parts of the same filing usable.
export const filingSchema = z.discriminatedUnion('form', [
  z.object({ ...common, form: z.literal('Incorporation'), directors: z.array(nonBlank), capital_inr: z.unknown() }),
  z.object({ ...common, form: z.literal('Accounts'), unit: z.unknown(), revenue: z.unknown(), profit: z.unknown() }),
  z.object({ ...common, form: z.literal('Annual return'), shareholders: count }),
  z.object({ ...common, form: z.literal('Share allotment'), shares: count, raised_inr: z.unknown() }),
  z.object({ ...loan, form: z.literal('Loan registered') }),
  z.object({ ...loan, form: z.literal('Loan repaid') }),
  z.object({ ...common, form: z.literal('Director left'), name: nonBlank }),
  z.object({ ...common, form: z.literal('Director joined'), name: nonBlank }),
])

export type ValidatedFiling = Readonly<z.infer<typeof filingSchema>>
export const knownForms: ReadonlySet<string> = new Set(filingSchema.options.map((option) => option.shape.form.value))
