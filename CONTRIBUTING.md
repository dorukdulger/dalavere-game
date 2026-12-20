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

You need [Node.js 20+](https://nodejs.org).

```sh
npm install
npm run dev
```

- Big screen: open `http://localhost:3000/?debug=1`. The debug panel lets you add fake players and start any mini game directly.
- Phones: scan the QR code in the lobby, or run `npm run phones -- 8` to connect 8 fake phones.

## Before you open a pull request

```sh
npm test        # unit and connection tests
npm run build   # type check and production build
```

Both should pass. If your change is visible (graphics, screens, controls), try it in the browser too and mention what you checked in the pull request.

## Please don't commit

- Video, audio or image clips. Meme clips are downloaded locally with `npm run memes` and are git-ignored on purpose.
- Anything from `data/` (photos and saved state from a party night).
- Personal information about real people.

## Content licensing

The code is under the [MIT License](LICENSE). `content/cah.json` includes cards adapted from Cards Against Humanity, which is licensed under [CC BY-NC-SA 2.0](https://creativecommons.org/licenses/by-nc-sa/2.0/). Changes to that file stay under CC BY-NC-SA 2.0.
