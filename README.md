# Cosmic Bubble Shooter

Static bubble shooter. Open `index.html` to play. `cosmic_bubble_shooter.html` is the same page.

```
index.html
css/styles.css
js/game.js
assets/images/bubbles/   ruby, sapphire, emerald, topaz, amethyst, cyan
assets/images/icons.svg  swap and restart icons
assets/audio/            shoot, bounce, snap, swap, drop, ceiling, level clear, game over
assets/audio/pop/        pop sounds for each combo and bubble in a clear
```

The aim line, stars, and pop particles are still drawn on the canvas.

## Run locally

From this folder:

```bash
python3 -m http.server 8080
```

Then visit http://localhost:8080

## GitHub Pages

1. Create a repository and push this folder.
2. In the repo: **Settings → Pages → Build and deployment → Deploy from a branch**.
3. Choose the branch (usually `main`) and folder **`/ (root)`**.
4. Save. The site URL will be `https://<username>.github.io/<repo>/`.
