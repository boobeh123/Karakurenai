## Description
This web application is a static webpage that utilizes a JavaScript 3D Library to render animations in the style of MadHouse, Inc. Each animation represents a poem from the Hyakunin Isshu, the hundred poems used in competitive karuta and *Chihayafuru*. Every single graphic & sound effect was created by Claude, through code.

## Demo
Deployed on Netlify: https://karakurenai.netlify.app/

## Poems
The poems play one after another. Each one was made by a different Claude model, and has its own link.

| Poem | Poet | Animation | Made by |
| --- | --- | --- | --- |
| [No. 17, ちはやぶる](https://karakurenai.netlify.app/#17) | Ariwara no Narihira | An afternoon karuta match, then the Tatsuta River dyed crimson | Claude Opus 5.5 |
| [No. 77, 瀬をはやみ](https://karakurenai.netlify.app/#77) | Retired Emperor Sutoku | The same match at dusk, then rapids that a boulder divides and that meet again | Claude Opus 5.6 |

## Features
* Static webpage deployed with Netlify
* Uses the Web Audio API to generate audio in the browser
* Responsive to mobile viewports
* Pause & Mute buttons
* A button for each poem
* Lowers the picture quality by itself when a device can't keep up
* Opens on a still picture for visitors who prefer reduced motion

## Technologies
<img src="https://profilinator.rishav.dev/skills-assets/html5-original-wordmark.svg" alt="HTML5" height="50" /><img src="https://profilinator.rishav.dev/skills-assets/css3-original-wordmark.svg" alt="CSS3" height="50" /><img src="https://profilinator.rishav.dev/skills-assets/javascript-original.svg" alt="JavaScript" height="40" />

## Optimization
* Keep the animation rolling each roll out
    * Add a poem from different models
    * Add a poem from newer models on release
