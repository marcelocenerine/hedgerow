# Hedgerow 🦔

A maze-chase game for the web browser. Guide a hedgehog through a moonlit hedge garden and gather every berry before the night hunters catch you.

<p align="center">
  <img src="screenshots/moonlit.png" width="600" alt="The hedgehog gathering berries in a hedge maze while a fox, owl, badger and weasel hunt it">
</p>

## Play

Open `index.html` in a web browser. There is nothing to install.

Or serve the folder locally (this needs Python 3) and visit <http://localhost:8137/>:

```bash
python3 -m http.server 8137 --bind 127.0.0.1
```

## Controls

| Action | Keys | Mouse steering | Touch |
|---|---|---|---|
| Move | Arrows or WASD | Point just ahead of the hedgehog | Swipe |
| Drop an apple | Space or Enter | Click | Tap the maze |
| Pause | P or Esc | Pause button | Pause button |
| Music on/off | N | Music button | Music button |
| Mute everything | M | Speaker button | Speaker button |

Choose between keys and mouse steering on the start screen.

## The hunters

- **Fox:** follows you directly.
- **Owl:** flies for the junction ahead of you.
- **Badger:** guards the berries you want next.
- **Weasel:** runs in bursts of speed, then rests. It can follow you down a burrow.

## Help in the garden

- **Moonflower:** curl up into a ball and knock hunters away.
- **Sunflower:** run much faster for 5 seconds. Hunters can still catch you.
- **Magnet:** nearby berries fly to you, even over hedges.
- **Dandelion:** its seeds send nearby hunters to sleep.
- **Apples:** drop one to distract the hunters. You start with three and find one more after each cleared garden, up to three.
- **Burrows:** tunnel to the burrow with the same colour.

The sunflower, magnet and dandelion take turns, and each stays for only 7 seconds.

## Difficulty

| Level | Hunters | What to expect |
|---|---|---|
| **Stroll** | None | Gather in peace, with nothing to lose |
| **Easy** | 1, then 2 from night 3 | Slow hunters, longer moonflowers and five lives |
| **Normal** | 2, with another on nights 3 and 5 | Hunters get quicker every night |
| **Hard** | All 4 from the start | Quick hunters that rarely rest, and shorter moonflowers |
| **Custom** | 0 to 4, your choice | The same number every night |

You can also pick one of four themes (Moonlit, Autumn, Winter, Spring) and one of five mazes, or get a new maze every night.

## Screenshots

| | |
|:---:|:---:|
| <img src="screenshots/menu.png" width="380" alt="Start screen with difficulty, steering, theme, burrow and maze choices"><br>Start screen | <img src="screenshots/spring.png" width="380" alt="A sunny garden with blossom on the hedges"><br>Spring theme |
| <img src="screenshots/dandelion.png" width="380" alt="Dandelion seeds drifting over sleeping hunters in a snowy garden"><br>Dandelion seeds, Winter theme | <img src="screenshots/caught.png" width="380" alt="The fox in a spotlight under the words The fox got you"><br>Caught, Autumn theme |
| <img src="screenshots/cleared.png" width="380" alt="Flowers filling the garden under the words Garden cleared"><br>Garden cleared | |

## Creators

- Isabela
- Júlia
- Marcelo
