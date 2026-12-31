# Mahjong with friends

Private online tables for Taiwanese 16-tile mahjong. One to four people play, and computer players fill empty seats.

## Put it online with Render

You need a GitHub account and a Render account.

1. Unzip this folder.
2. On GitHub, create a new repository. A private one is fine. Choose "uploading an existing file", then drag in everything **inside** this folder, including the `public` folder. Commit.
3. On Render, choose New, then Web Service. Connect GitHub and pick the repository.
4. Use these settings:
   - Language: Node
   - Region: the one closest to your players (Singapore suits Taiwan)
   - Build command: `npm install`
   - Start command: `node server.js`
   - Instance type: Free
5. Create the service. When it is live, open the address Render shows you. That is your website.

Menus on both sites may be worded slightly differently.

Any other host that runs a normal, always-on Node 20+ process also works. Hosts that only run short functions do not. Run a single instance, because tables are kept in memory.

## Try it on your own computer

Install Node 20 or later, open a terminal in this folder and run:

    node server.js

Then open http://localhost:3000. To play two seats on one computer, open the second one in a private window.

## Good to know

- Tables live in memory. If the server restarts or goes to sleep, games in progress are lost.
- The next hand starts once everyone has confirmed the scoring. Someone who has been disconnected for a minute no longer holds it up.
- A table closes 15 minutes after everyone has disconnected.
- There are no accounts, and nothing is stored apart from names at open tables. Anyone with a table's code can take an open or computer seat.
- Not included: declared ready (報聽), 七搶一 and wins on the opening deal.

## Files

- `server.js`: tables, seats, time limits
- `game.js`: the rules of play and the computer players
- `public/rules.js`: tai values and scoring (change values in the `PAT` list)
- `public/scoring.js`: the scoring screen and its explanations
- `public/`: the page itself
- `test.js`: run `npm test` to check everything
