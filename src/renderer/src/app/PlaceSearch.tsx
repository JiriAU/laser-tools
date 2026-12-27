/** Finding a place by its address or name, for the tools that draw a map of somewhere. */

import { Search } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { type FoundPlace, SEARCH_CREDIT, latLonFromText, parsePlaces } from '../core/places/search'
import { errorText, platform } from '../platform'
import { Button, TextInput } from '../ui/controls'

type Found = { kind: 'idle' } | { kind: 'busy' } | { kind: 'places'; asked: string; places: FoundPlace[]; picked: number } | { kind: 'failed'; text: string }

/**
 * A box to type an address, a town or a landmark into, and the places a search server finds for
 * it, the likeliest taken straight away and the others to pick instead. A latitude and longitude
 * pasted from a map site is taken as it is, without asking anybody. The server is asked only
 * when Search or Enter is pressed, never while typing.
 */
export function PlaceSearch(props: {
  /** a place was found, or picked from those found; one given as latitude and longitude has no name */
  onFound: (place: FoundPlace) => void
}): ReactNode {
  const [text, setText] = useState('')
  const [found, setFound] = useState<Found>({ kind: 'idle' })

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
      if (places.length > 0) props.onFound(places[0])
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
                  props.onFound(place)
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
    </div>
  )
}
