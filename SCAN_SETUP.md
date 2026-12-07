# Screenshot upload (/scan): setup

Leaders run `/scan` in Discord and get a private link (valid 60 minutes) to an upload page.
They drop in Alliance Duel and Cheese Trap screenshots, check any flagged names, and press Save all.
Members keep using `/leaderboards` as before.

## 1. Environment variables

Add these to `.env.local` and to Vercel (Project → Settings → Environment Variables):

| Name | Required | What it is |
| --- | --- | --- |
| `GEMINI_API_KEY` | yes | Free key from Google AI Studio (aistudio.google.com). Never paste it in chat. |
| `SCAN_SECRET` | yes | Any random text, 16+ characters. Signs the upload links. Make one with `openssl rand -hex 32`. |
| `APP_URL` | on non-Vercel hosts | The site address, e.g. `https://hod-tracker.vercel.app`. On Vercel it falls back to the production URL. |
| `GEMINI_MODEL` | no | Model id. Default `gemini-flash-latest`. If it errors, copy the exact Flash model id from AI Studio. |
| `GEMINI_FALLBACK_MODEL` | no | Used when the first model is out of free quota. Default `gemini-flash-lite-latest`. |

## 2. Register the new command

```
npx tsx --env-file=.env.local scripts/register.ts
```

## 3. Check it

```
npx tsx scripts/test-scan.ts      # no keys needed
```

Then deploy, run `/scan` in Discord, and try the two sample screenshots.

## How it uses the free quota

The page sends screenshots in batches of up to 10, one Gemini request per batch.
100 screenshots ≈ 10 requests. If the daily free limit is hit, the page says so; screenshots
marked "!" can be read again later, and nothing already read is lost until the page is closed.

## What gets saved

- **Alliance Duel:** one entry per member per day, same as `/ad log` with a score (marked "(scan)" in loggedBy).
  The day comes from the selected day tab; screenshots without one are listed for the leader to pick a day.
- **Cheese Trap:** each run card is a run. Everyone in its screenshots gets 5; damage at or above the
  "Max reward at" amount gets 10. Leaving max empty is fine: add it later by choosing "Add to Cheese N"
  with the max filled in, and everyone in that run is re-checked. Max per trap level is remembered
  in Firestore `settings/cheese`.
- Points are always recalculated on the server; Save is safe to press twice.

## Files

- `lib/scan/reader.ts` screenshot reader (swap Gemini for another service here)
- `lib/scan/merge.ts` merging overlapping screenshots, name matching (runs in the browser)
- `lib/scan/save.ts` saving to Firestore
- `lib/scan/token.ts` signed upload links
- `lib/amount.ts` "550M", "40.6B", "550,000,000" → numbers
- `lib/commands/scan.ts` the `/scan` command
- `app/scan/` the upload page · `app/api/scan/` its API
