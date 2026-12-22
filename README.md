# Floppy Football public hosting

This folder contains the game and its multiplayer server. One running server
supports multiple two-player rooms. Room state lives in server memory and is
cleared on restart. Player profiles and stats stay in each browser.

## Publish on Render

1. Put the files in this folder at the root of a Git repository.
2. In Render, create a Web Service from that repository.
3. Select Node, use build command `npm install` and start command `npm start`.
4. Choose a plan and deploy. The included render.yaml also describes a free
   web service if you use Render Blueprints.
5. Open the public URL Render gives you. Both players open that same URL,
   select Online, and use Host room or Join room with the room code.

Free services may sleep when idle. The host player's browser must remain open
and active during a match because it runs the match simulation.

## Run locally

With Node.js 20 or later, run `npm start` in this folder and open the address
shown in the terminal. No extra packages are required.
