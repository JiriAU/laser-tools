/** Finding a place by its address or name, for the tools that draw a map of somewhere. */

import { Search, X } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { type FoundPlace, SEARCH_CREDIT, latLonFromText, parsePlaces } from '../core/places/search'
import { foundFromUsed, sameSpot, usedPlaceLabel } from '../core/places/used'
import { errorText, platform } from '../platform'
import { Button, Field, Select, TextInput } from '../ui/controls'
import { forgetPlace, noteFoundPlace, useUsedPlaces } from './usedPlaces'

type Found = { kind: 'idle' } | { kind: 'busy' } | { kind: 'places'; asked: string; places: FoundPlace[]; picked: number } | { kind: 'failed'; text: string }

/**
 * A box to type an address, a town or a landmark into, and the places a search server finds for
 * it, the likeliest taken straight away and the others to pick instead. A latitude and longitude
 * pasted from a map site is taken as it is, without asking anybody. The server is asked only
 * when Search or Enter is pressed, never while typing.
 *
 * Under it, the places maps were made of before, to pick one again without a search. A tool puts
 * a place on that list when it makes its map (see rememberPlace), not when the place is found.
 */
export function PlaceSearch(props: {
  /** where the tool's map is now, so that the list of places used before can show which one it is */
  at: { lat: number; lon: number }
  /** a place was found, or picked from those found or used before; one given as latitude and longitude has no name */
  onFound: (place: FoundPlace) => void
}): ReactNode {
  const [text, setText] = useState('')
  const [found, setFound] = useState<Found>({ kind: 'idle' })
  const used = useUsedPlaces((s) => s.places)
  const here = used.findIndex((p) => sameSpot(p, props.at))

  /** Hand a place of a search to the tool. */
  const take = (place: FoundPlace): void => {
    noteFoundPlace(place)
    props.onFound(place)
  }

  const search = async (): Promise<void> => {
    const asked = text.trim()
    if (found.kind === 'busy' || asked === '') return
    const typed = latLonFromText(asked)
    if (typed) {
      setFound({ kind: 'idle' })
      props.onFound({ name: '', short: '', where: '', country: '', ...typed })
      return
    }
    setFound({ kind: 'busy' })
    try {
      const places = parsePlaces(new TextDecoder().decode(await platform.fetchMap({ kind: 'address', text: asked })), asked)
      setFound({ kind: 'places', asked, places, picked: 0 })
      if (places.length > 0) take(places[0])
    } catch (e) {
      setFound({ kind: 'failed', text: errorText(e) })
    }
  }

  return (
    <div className="flex flex-col gap-1.5" data-place-search>
      <div className="flex items-center gap-1.5">
        <TextInput ariaLabel="Find a place" value={text} onChange={setText} onEnter={() => void search()} placeholder="Address, town or landmark" />
        <Button disabled={found.kind === 'busy' || text.trim() === ''} onClick={() => void search()} title="Look the place up on the internet">
          <Search size={14} /> {found.kind === 'busy' ? 'Searching…' : 'Search'}
        </Button>
      </div>
      {found.kind === 'places' && found.places.length > 0 && (
        <ul role="listbox" aria-label="Places found" className="m-0 flex list-none flex-col gap-0.5 p-0">
          {found.places.map((place, i) => (
            <li key={`${place.name}|${place.where}|${place.lat}|${place.lon}`} role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={i === found.picked}
                onClick={() => {
                  setFound({ ...found, picked: i })
                  take(place)
                }}
                className={`flex w-full flex-col rounded-md border px-2 py-1 text-left leading-snug ${
                  i === found.picked ? 'border-accent bg-raised text-text' : 'border-transparent text-muted hover:bg-raised hover:text-text'
                }`}
              >
                <span>{place.name}</span>
                {place.where && <span className="text-[12px] text-faint">{place.where}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {found.kind === 'places' && found.places.length === 0 && (
        <p data-place-problem className="m-0 text-[12px] leading-snug text-bad">
          Nothing was found for “{found.asked}”. Try it with the town, or with fewer words.
        </p>
      )}
      {found.kind === 'failed' && (
        <p data-place-problem className="m-0 text-[12px] leading-snug text-bad">
          {found.text}
        </p>
      )}
      <p className="m-0 text-[12px] leading-snug text-faint">
        Search sends what you typed to a search server on the internet, and keeps the answer on this computer. A latitude and longitude, such as -33.8568, 151.2153, is taken as it is. {SEARCH_CREDIT}.
      </p>
      {used.length > 0 && (
        <Field label="Used before">
          <div className="flex min-w-0 items-center gap-1">
            <Select
              ariaLabel="Places used before"
              width={176}
              value={here < 0 ? '' : String(here)}
              onChange={(value) => {
                const place = used[Number(value)]
                if (value === '' || !place) return
                setFound({ kind: 'idle' })
                props.onFound(foundFromUsed(place))
              }}
              options={[...(here < 0 ? [{ value: '', label: 'Pick a place…' }] : []), ...used.map((p, i) => ({ value: String(i), label: usedPlaceLabel(p) }))]}
            />
            <button
              type="button"
              aria-label="Forget this place"
              title="Take this place off the list"
              disabled={here < 0}
              onClick={() => forgetPlace(used[here])}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-faint hover:bg-raised hover:text-bad disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-faint"
            >
              <X size={14} />
            </button>
          </div>
        </Field>
      )}
    </div>
  )
}
