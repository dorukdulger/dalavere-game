# Contributing

Thanks for helping out! This is a party game for one big screen, with everyone's phone as a controller. The UI and most docs are in Turkish, but you can write issues and pull requests in Turkish or English.

## How to send a change

You can't push to this repository directly. Use a fork:

1. Fork the repo on GitHub, then clone your fork.
2. Create a branch off `main` with a short, descriptive name (for example `zoomies/new-power-up`).
3. Make your change and run the checks below.
4. Push the branch to your fork and open a pull request against `main`.

The maintainer reviews and merges every pull request. Please keep each pull request about one thing: a smaller pull request gets reviewed faster.

## Running it locally

You need [Node.js 22.12+](https://nodejs.org).

```sh
npm install
npm run dev
```

- Big screen: open `http://localhost:3000/?debug=1`. The debug panel lets you add fake players and start any mini game directly.
- Meme clips (optional): `npm run memes:download` installs our ready-made pack, no extra tools needed. To build your own set instead, edit `content/memes.txt` and run `npm run memes`. The game also works with no clips at all.
- Film stills (optional): `npm run frames:download` installs the ready-made set, no extra tools needed. Without them the film game falls back to emoji questions. To extract them yourself, `npm run frames` needs `ffmpeg` and `yt-dlp` (`winget install Gyan.FFmpeg yt-dlp.yt-dlp` on Windows, `brew install ffmpeg yt-dlp` on macOS).
- Phones: scan the QR code in the lobby, or run `npm run phones -- 8` to connect 8 fake phones.

## Before you open a pull request

```sh
npm test        # unit and connection tests
npm run build   # type check and production build
```

Both should pass. If your change is visible (graphics, screens, controls), try it in the browser too and mention what you checked in the pull request.

## Please don't commit

- Video, audio or image clips. Meme clips are git-ignored on purpose; they are shared as a separate download (`npm run memes:download`). To suggest a new clip, add its line to `content/memes.txt`: link, time range (`00:03-00:11`) and the situation it plays in. The list of situations is at the top of that file.
- Anything from `data/` (photos and saved state from a party night).
- Personal information about real people.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE). Only send content (questions, sentences, cards) that you wrote yourself or that is free to use.
