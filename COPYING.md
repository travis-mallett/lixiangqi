# Copying Lixiangqi

Lixiangqi is derived from Lila. Files inherited from Lila are copyright
(c) 2012-2026 the Lila authors. Lixiangqi-specific files and modifications are
copyright (c) 2026 the Lixiangqi authors and contributors.

For a list of the upstream authors, see
https://github.com/lichess-org/lila/graphs/contributors. Lixiangqi authors are
identified by this repository's commit history.

Unless a file states otherwise or is listed as an exception below, Lixiangqi is
free software; you can redistribute and/or modify it under the terms of the GNU
Affero General Public License as published by the Free Software Foundation;
either version 3 of the License, or (at your option) any later version.

Lixiangqi is distributed in the hope that it will be useful, but WITHOUT ANY
WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR
A PARTICULAR PURPOSE. See the GNU Affero General Public License for more
details.

See the LICENSE file for a copy of the _GNU Affero General Public License_.

## Exceptions (free)

The inbox uses Signal Symbols, copyright Signal Messenger, LLC, under AGPL-3.0-only. See the [font notice](public/font/signal-symbols/NOTICE.txt) and [license](public/font/signal-symbols/LICENSE.txt).

The inbox lightbox, attachment menu and message link recognition adapt Signal Desktop
code, copyright Signal Messenger, LLC, under AGPL-3.0-only. The bundled Inter Regular
font uses the SIL Open Font License. See the [Signal source revision](https://github.com/signalapp/Signal-Desktop/tree/848443afc3fcc74a0e127ba4f4d8554b95da856e) and [Inter license](public/font/inbox-inter-LICENSE.txt).

`public/jieqi-engine/jqe/` contains jqe by Devin O'Keefe, including its trained
`it014.jqn` network, under the MIT license. See the accompanying `LICENSE.txt`,
`SOURCE.txt`, and `source.zip`. LiXiangQi's browser integration is built by
`scripts/jieqi-engine/build_jqe.py`.

<!-- prettier-ignore -->
Files | Author(s) | License
--- | --- | ---
public/font/lichess.{sfd,woff,woff2} | [Dave Gandy](http://fontawesome.io/), [GitHub](https://github.com/primer/octicons), [Webalys](http://www.webalys.com/), [Zurb](http://zurb.com/playground/foundation-icon-fonts-3), [Daniel Bruce](http://www.entypo.com/), [Shapemade](http://steadysets.com/), [Sergey Shmidt](http://designmodo.com/linecons-free/) and the Lichess authors | [OFL](http://scripts.sil.org/cms/scripts/page.php?site_id=nrsi&id=OFL), [MIT](https://github.com/primer/octicons/blob/master/LICENSE), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), AGPLv3+
public/font/lichess.chess.{sfd,woff,woff2} | the [pgn4web](http://pgn4web.casaschi.net/home.html) authors | [GPLv2+](https://www.gnu.org/licenses/gpl-2.0.txt)
Noto Sans in public/font | [Google](https://fonts.google.com/specimen/Noto+Sans) | [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0)
Roboto in public/font | [Christian Robertson](https://fonts.google.com/specimen/Roboto) | [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0)
Segment7 in public/font | [Cedders](https://www.fontspace.com/cedders) | [SIL Open Font License](https://www.fontspace.com/help#license-17)
public/images/emoji/horsey.webp | cham, michael1241 | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)
public/images/trophy | [James Clarke](https://github.com/clarkerubber/Staunton-Pieces/tree/master/Trophies) | [MIT](https://github.com/clarkerubber/Staunton-Pieces/blob/master/LICENSE)
public/flags | [Go Squared Ltd.](https://www.gosquared.com/resources/flag-icons/) | [MIT](https://github.com/gosquared/flags/blob/master/LICENSE.txt)
public/flags/ES-AN.webp | [Miguillen](https://commons.wikimedia.org/wiki/User:Miguillen) | [CC-BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Flag_of_Andaluc%C3%ADa.svg)
public/flags/PT-30.webp | [Brian Boru](https://commons.wikimedia.org/wiki/User:Brian_Boru), [Nuno Tavares](https://commons.wikimedia.org/wiki/User:Nuno_Tavares) | [CC-BY-SA 1.0](https://commons.wikimedia.org/wiki/File:Flag_of_Madeira.svg)
public/images/learn/pieces | Thibault Duplessis and [Colin M.L. Burnett](https://en.wikipedia.org/wiki/User:Cburnett) | [GPLv2+](https://www.gnu.org/licenses/gpl-2.0.txt)
SVG in ui/learn/src/apple.ts | [Sensa](https://www.svgrepo.com/svg/434273/star) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/deed.en)
public/flair/img/symbols.neovim-mark.webp | Jason Long | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) (Modified by converting to webp and resizing)
public/flair/img/symbols.helix-logo.webp | [jakenvac](https://github.com/jakenvac) | [MPL 2.0](https://www.mozilla.org/en-US/MPL/2.0/)
ui/lib/src/game/xiangqi.ts, ui/xiangqi | [PyChess Variants authors](https://github.com/gbtami/pychess-variants/tree/7dc114b1ce2c12fed294d36db2db04dd59857d9b) and Lixiangqi contributors | [GPLv3](https://www.gnu.org/licenses/gpl-3.0.html)
public/images/board/svg/xiangqi-{wikipedia,tournament,file-coordinates}.svg, ui/lib/css/theme/wudang/glyphs.json | [Wj654cj86](https://commons.wikimedia.org/wiki/User:Wj654cj86) and Lixiangqi contributors | Public-domain source artwork; Lixiangqi modifications are AGPLv3+
public/images/board/svg/lixiangqi-default.svg | [Wj654cj86](https://commons.wikimedia.org/wiki/User:Wj654cj86), [Christian Robertson](https://fonts.google.com/specimen/Roboto), and Lixiangqi contributors | Public-domain board artwork and a wordmark outlined from Roboto ([Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0)); Lixiangqi modifications are AGPLv3+
public/piece/xiangqi-wudang | Lixiangqi contributors, derived from Wj654cj86's public-domain Xiangqi pieces | AGPLv3+
public/piece/default-wood | [PyChess Variants contributors](https://github.com/gbtami/pychess-variants/tree/6e38d77426991710ec4a1d641773e17cb66f921a/static/images/pieces/xiangqi/ttxqhanzi) and Lixiangqi contributors | [AGPLv3+](https://www.gnu.org/licenses/agpl-3.0.html); adapted colors, raster grain, and lighting
public/piece/xiangqi-paper-traditional | [PyChess Variants contributors](https://github.com/gbtami/pychess-variants/tree/6e38d77426991710ec4a1d641773e17cb66f921a/static/images/pieces/xiangqi/lishu) | [AGPLv3+](https://www.gnu.org/licenses/agpl-3.0.html); original SVGs with filenames adapted to LiXiangQi
public/piece/xiangqi-{international,western} | [PyChess Variants authors](https://github.com/gbtami/pychess-variants/tree/10f48bc32658f856628da5fb8b3ed723e0e089d6/static/images/pieces/xiangqi) | [AGPLv3](https://www.gnu.org/licenses/agpl-3.0.html)
public/piece/xiangqi-white*, public/images/board/svg/xiangqi-light-wood*, bin/gen/pychess-white/source | [PyChess Variants contributors](https://github.com/pychess/pychess-variants/tree/4e1e3b4794d7e7da5d276c6325fe1efc4ebbe554/static) and LiXiangQi contributors | [AGPLv3+](https://www.gnu.org/licenses/agpl-3.0.html); original hnz/ct2 outlines, adapted white body and light-wood board. Additional variant lettering follows doc/design/three-kingdoms-pieces.md.
public/pikafish-web/pikafish.{js,wasm}, public/pikafish-web/pikafish-source.tar.gz, scripts/pikafish-web | [Pikafish authors](https://github.com/official-pikafish/Pikafish/tree/4c17cee11f888ae1d48a9494f2e2239f019f0a1f) and Lixiangqi contributors | [GPLv3](https://www.gnu.org/licenses/gpl-3.0.html)
public/sound/standard/{LearnCapture,NewChatMessage}.mp3 | [Enigmahack](https://github.com/Enigmahack) | AGPLv3+
public/sound/standard/{PuzzleStormEnd,PuzzleStormGood}.mp3 | [EdinburghCollective](http://lichess.org/@/EdinburghCollective) | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)
public/sound/wuxia3/Music.mp3 | [PeriTune, “Wuxia3”](https://peritune.com/blog/2021/05/22/wuxia3/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
public/sound/gentle-ancient/Music.mp3 | [碎碎平安的碎碎, 《温婉的古风音乐》](https://www.ear0.com/sound/show/soundid-43881) | [CC BY 3.0 China](https://creativecommons.org/licenses/by/3.0/cn/)
public/sound/jungle/*.mp3 | Freesound contributors (Breviceps, toefur, skymary, Mafon2, AUDACITIER, crazymonke9, TobiasKosmos, be-steele, qubodup, CGEffex, eZZin, Aegersum, craigsmith, Jasher70, D.jones, michorvath, nilbul, EpicWizard, dslrguide, dave.des, Mondschein90, AudioPapkin); see [Jungle sound credits](public/sound/jungle/CREDITS.md) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (trimmed, normalized, and MP3-encoded)

public/images/puzzle-themes/\*.svg [game-icons.net](https://game-icons.net/about.html) [CC BY 3.0](http://creativecommons.org/licenses/by/3.0/)

public/images/puzzle-themes/\*.webp Original AI-generated LiXiangQi artwork; see the art direction and generation prompts for the [chariot icons](doc/design/chariot-theme-icons.md), [horse icons](doc/design/horse-theme-icons.md), [cannon icons](doc/design/cannon-theme-icons.md), [soldier icons](doc/design/soldier-theme-icons.md), [general icon](doc/design/general-theme-icon.md), and [brushstroke icon background](doc/design/puzzle-theme-brush-ring.md).
translation/source/puzzleTheme.xml | the lila authors and contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

## Exceptions (non-free)

<!-- prettier-ignore -->
Files | Author(s) | License
--- | --- | ---
public/pikafish-web/pikafish.nnue | [official-pikafish/Networks](https://github.com/official-pikafish/Networks#nnue-license) | [Separate NNUE terms](public/pikafish-web/NNUE-License.md): legal use only; commercial use requires permission
public/sound/standard/{LearnFailure,LearnLevelComplete,LearnLevelStart,LearnStageComplete,LearnStageStart,PracticeFailure,PracticeSuccess,Yeet}.mp3 | Inherited Lila sound assets formerly distributed under `public/sound/other` | Original Lila non-free sound exception
- Remaining inherited Lila sounds in `public/sound` that are not attributed above
- Remaining inherited Lila artwork in `public/images` that is not attributed above

`public/piece/celestial-lacquer/` and `bin/gen/celestial-lacquer/source/` contain
original AI-generated LiXiangQi artwork, plus a rendered Wudang glyph used only
as a lettering reference (see the Wudang attribution above). All painted faces, variant inscriptions
and backs were created with the built-in ImageGen tool; prompts and provenance
are recorded in `bin/gen/celestial-lacquer/prompts.json`. The SVG files embed
the raster artwork without external images or runtime fonts.

## Qing Jade pieces

`public/piece/qing-jade/` and its vector masters in `bin/gen/qing-jade/` adapt
**Jade Chinese chess pieces, The National Palace Museum, Taipei, CC BY 4.0 @ www.npm.gov.tw**.
LiXiangQi traced the photographed carvings, inlaid rings and polished edges, reconstructed
the plain backs and adapted the material and lettering for variants. Additional inscriptions use the project's
TW-Kai outlines. [Museum record](https://digitalarchive.npm.gov.tw/opendata/Pub/DetailEng/2465?dep=U&mode=full) ·
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) ·
[Outline attribution](doc/design/three-kingdoms-pieces.md#outline-authoring-and-attribution)

## External services

Lichess as deployed on https://lichess.org/ also uses these external services:

- [Cloudflare](https://www.cloudflare.com/) to serve static assets, DNS lookups for email validation
- [twitch](https://www.twitch.tv/) for featured livestreams
- [YouTube](https://www.youtube.com) for featured livestreams and the [Video library](https://lichess.org/video)
- [stripe](https://stripe.com/) and [PayPal](https://www.paypal.com) for [Patron donations](https://lichess.org/patron)
- [openexchangerates.org](https://openexchangerates.org/) for donations in local currencies
- [Spreadshirt](https://lichess.myspreadshop.net/) for the [Swag store](https://lichess.org/swag)
- [mailcheck.p.rapidapi.com](https://rapidapi.com/Top-Rated/api/e-mail-check-invalid-or-disposable-domain)
- [Amazon SES](https://aws.amazon.com/ses/) for transactional email
- [check.torproject.org](https://check.torproject.org/torbulkexitlist) for a list or Tor exit nodes
- [detectlanguage.com](https://detectlanguage.com/)
- [Google Cloud Messaging](https://developers.google.com/cloud-messaging/) for mobile notifications
- [PeerJS](https://peerjs.com/) for voice chat
- [crowdin](https://crowdin.com/project/lichess) for localization

## AB-JChess

`public/jieqi-engine/abjchess/` distributes AB-JChess 20261127 by Huorongrong and
Laoxu (Kouza), including `abjchess-20261127.nnue`, under the project's GNU GPLv3
declaration in its [engine README](https://github.com/lxsgx23/AB-JChess/blob/26ed809bed760f112455f17126983ed5bf1e51bc/abjchess/README.md).
Pinned revision: `26ed809bed760f112455f17126983ed5bf1e51bc`.
The directory includes GPL, authors, jqe MIT and third-party notices. Its
`source.zip` contains corresponding modified source, trainer, network and build
scripts. `SOURCE.txt` records dated modifications and reproduction instructions.
Distribute these files together with the engine and network.

## Cracked Stone board

`public/images/board/svg/xiangqi-cracked-stone*.svg` combines an AI-edited
stone texture based on the user-supplied board reference with original LiXiangQi
grid and frame geometry. Its standard river lettering is directly traced from
that reference. Three Kingdoms reuses the outlined labels credited in
[the three-player theme provenance](public/images/board/svg/three-player-themes.design.md).
The prompt, source hashes and tracing method are recorded in
[the source manifest](bin/gen/cracked-stone/source.json). No original author or
license was supplied for the reference lettering; this record does not assign it
a new license.
