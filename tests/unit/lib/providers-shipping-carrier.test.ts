/**
 * The two carrier adapters.
 *
 * The live one's contract is a refusal, and that is deliberate: no Iranian
 * carrier's rate API is integrated, so a live carrier cannot be priced. Returning
 * zero would ship for free, and returning a guess would charge for a service the
 * shop cannot buy. The fake is priced from the row so a screenshot is repeatable.
 */
import {
   CarrierQuoteUnavailableError,
   FAKE_CARRIER_DEFAULTS,
   FakeShippingCarrierProvider,
   LiveShippingCarrierProvider,
   fakeCarrierSettings,
   resolveShippingCarrierProvider,
} from '@/lib/providers/shipping-carrier'

const parcel = { city: 'تهران', weightGrams: 1200, subtotal: 5_000_000 }

describe('LiveShippingCarrierProvider', () => {
   it('refuses to quote, naming the carrier', async () => {
      await expect(
         new LiveShippingCarrierProvider('Tipax').quote()
      ).rejects.toThrow('CARRIER_RATES_NOT_INTEGRATED:Tipax')
   })

   it('throws a typed error so callers can map it', async () => {
      /* `quoteShippingWithCarrier` catches this and turns it into
         `CARRIER_QUOTE_UNAVAILABLE`; without the type it would have to match on
         the message. */
      await expect(
         new LiveShippingCarrierProvider('Post').quote()
      ).rejects.toBeInstanceOf(CarrierQuoteUnavailableError)
   })
})

describe('FakeShippingCarrierProvider', () => {
   const adapter = new FakeShippingCarrierProvider(FAKE_CARRIER_DEFAULTS)

   it('charges the base plus a rounded-up kilogram', async () => {
      /* 1.2 kg bills as 2 kg: every carrier that bills by the kilogram rounds up,
         and a fake that undercharged would hide a pricing bug rather than
         demonstrate the flow. */
      const quote = await adapter.quote(parcel)

      expect(quote.amount).toBe(FAKE_CARRIER_DEFAULTS.baseToman + 2 * FAKE_CARRIER_DEFAULTS.perKgToman)
      expect(quote.etaDays).toBe(FAKE_CARRIER_DEFAULTS.etaDays)
   })

   it('charges one kilogram for a parcel under a kilogram', async () => {
      const quote = await adapter.quote({ ...parcel, weightGrams: 10 })

      expect(quote.amount).toBe(FAKE_CARRIER_DEFAULTS.baseToman + FAKE_CARRIER_DEFAULTS.perKgToman)
   })

   it('charges one kilogram when the weight is unknown', async () => {
      /* `weightGrams` defaults to 0 upstream, and a zero-weight parcel does not
         exist — the floor of one is what keeps a missing weight from producing a
         free shipment. */
      const quote = await adapter.quote({ ...parcel, weightGrams: 0 })

      expect(quote.amount).toBe(FAKE_CARRIER_DEFAULTS.baseToman + FAKE_CARRIER_DEFAULTS.perKgToman)
   })

   it('uses the whole hundred-kilogram band without losing precision', async () => {
      const quote = await adapter.quote({ ...parcel, weightGrams: 99_001 })

      expect(quote.amount).toBe(FAKE_CARRIER_DEFAULTS.baseToman + 100 * FAKE_CARRIER_DEFAULTS.perKgToman)
   })
})

describe('fakeCarrierSettings', () => {
   it('reads an override out of the settings column', () => {
      expect(
         fakeCarrierSettings({ baseToman: 1000, perKgToman: 2000, etaDays: 5 })
      ).toEqual({ baseToman: 1000, perKgToman: 2000, etaDays: 5 })
   })

   it('falls back per key, keeping the rest', () => {
      expect(fakeCarrierSettings({ baseToman: 1000 })).toEqual({
         baseToman: 1000,
         perKgToman: FAKE_CARRIER_DEFAULTS.perKgToman,
         etaDays: FAKE_CARRIER_DEFAULTS.etaDays,
      })
   })

   it('rejects negative and non-numeric values', () => {
      /* A negative rate is not a discount, it is a refund; a string is not a
         number. Both fall back rather than being coerced. */
      expect(
         fakeCarrierSettings({ baseToman: -5, perKgToman: '900', etaDays: null })
      ).toEqual(FAKE_CARRIER_DEFAULTS)
   })

   it('survives a settings value that is not an object', () => {
      expect(fakeCarrierSettings(null)).toEqual(FAKE_CARRIER_DEFAULTS)
      expect(fakeCarrierSettings('nonsense')).toEqual(FAKE_CARRIER_DEFAULTS)
      expect(fakeCarrierSettings([1, 2, 3])).toEqual(FAKE_CARRIER_DEFAULTS)
   })
})

describe('resolveShippingCarrierProvider', () => {
   it('builds the fake for a Fake row', () => {
      expect(
         resolveShippingCarrierProvider('Post', 'Fake', {}, 'development').name
      ).toBe('fake')
   })

   it('builds the live adapter for a Live row', () => {
      expect(
         resolveShippingCarrierProvider('Tipax', 'Live', {}, 'development').name
      ).toBe('live')
   })

   it('refuses a fake carrier in production', () => {
      /* Same gate as the other three surfaces: a production shop with a fake
         carrier would quote a price no carrier will honour. */
      expect(() =>
         resolveShippingCarrierProvider('Post', 'Fake', {}, 'production')
      ).toThrow('FAKE_PROVIDER_FORBIDDEN_IN_PRODUCTION:shipping:Post')
   })
})
