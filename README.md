<h1 align="center">JittersCluster</h1>

<p align="center">Темы приборной панели для BMW iDrive 7 (MGU). Ставится через MGU Store.<br>
Cluster-themes app for BMW iDrive 7 head units, installed through the community MGU Store.</p>

<p align="center"><img src="docs/images/cluster-gt3.gif" width="900" alt="GT3 на приборке"></p>

JittersCluster перерисовывает всю приборку (1920x720) в одной из **50 тем** и собирает в одном приложении несколько проектов:

- **Highway** — своя тема для трассы: крупная скорость, круиз-контроль, карта Waze, часы, передача, температура за бортом и бензин ([подробно](apps/jitters_cluster/README.md#highway));

- **Cluster Themes** от [bimmer-lab/apps](https://github.com/bimmer-lab/apps) (MIT) — основа: движок, 13 тем (GT3, M, M view, Vector, Sport, Minimal, Track, Drag, Rally, Retro 80s, Cruise, Dyno, Ribbon), карта Waze внутри темы, автозапуск, единицы, режимы подключаемых гибридов, **Leave BMW's bottom strip clear**;
- **KurdBimmer Themes** от [FDX100/KB](https://github.com/FDX100/KB) (MIT) — 25 тем (Apex, Alpina, Concept, Live Cockpit, Eco, Classic, Classic Map, Night Drive, M Digital, Blue Dials, ePower, Digital Rain, Neon City, Glass, E46 M3, Hybrid, Luxe, Arc Digital, Starlight, Dewdrop, Cream, Radar, Radar Red, Navi, M Dials) и кнопка **Cluster black? Restart it**;
- **Zeiger** от [vucko-adv/apps](https://github.com/vucko-adv/apps) (MIT) — 8 тем со своим движком: Vintage, VFD, Apex, Dark Moon (с Underpass и Mist), Ember, Horizon, Corsa, Concours; в списках они называются Zeiger …, их настройки на вкладке **Zeiger**;
- три темы из форков Cluster Themes (MIT): **S58 Race** ([Carrajaula](https://github.com/Carrajaula/bimmer-lab-apps)), **M + TPMS** ([8g6487](https://github.com/8g6487/bimmer-lab-apps)) и **E36** ([aidac](https://github.com/aidac/apps)).

Что нового по сравнению с исходниками:

- обе кнопки в одном приложении: **Cluster black? Restart it** (вкладка Themes и последняя строка Settings) и **Leave BMW's bottom strip clear** (Settings);
- **Leave BMW's bottom strip clear** работает со всеми 50 темами, в том числе Zeiger: у Cream чуть уменьшаются циферблаты и поднимается LCD, у Cream и Radar фон кончается над полосой BMW;
- галерея тем на вкладке Themes листается страницами, а длинные списки тем прокручиваются;
- **избранные темы:** звёздочка в углу каждой темы. Избранные идут первыми в галерее и в списках тем для режимов, а кнопка со звездой рядом со стрелками галереи оставляет только их.

<p align="center"><img src="docs/images/page-cluster-themes.png" width="900" alt="Страница JittersCluster на центральном экране"></p>

## Установка

Нужен BMW с iDrive 7 (MGU), установленный [MGU Store](https://github.com/robertnisipeanu/mgu-store) и приложение **cluster-render** из [robertnisipeanu/idrive-apps](https://github.com/robertnisipeanu/idrive-apps): все темы рисуются через него, поэтому его ставят первым.

**Для карты Waze внутри темы** (Highway, GT3, M, Sport, Vector и другие темы с окном под карту) нужен ещё **Maps on cluster** из того же [robertnisipeanu/idrive-apps](https://github.com/robertnisipeanu/idrive-apps):

| Что | Версия |
|---|---|
| cluster-render | **0.8.2 или новее** |
| waze-on-cluster (часть Maps on cluster) | **0.14.5 или новее** |

- waze-on-cluster **0.10.9 и старше** тоже работает, по старому способу («start panel»): карта встаёт на фиксированное место под темой.
- waze-on-cluster **с 0.10.10 по 0.14.4** карту в тему не отдаёт: тема рисуется без карты, а приложение пишет, что waze-on-cluster нужно обновить до 0.14.5+.
- Без Maps on cluster темы работают как обычно, просто без карты.

1. В MGU Store откройте **Settings → Add source** и введите **`Jitters0/JittersCluster`** (или ссылку `https://github.com/Jitters0/JittersCluster`). На вопрос, за чем следить, выберите ветку **main**.
2. Если на машине ещё нет **cluster-render**, поставьте его (источник `robertnisipeanu/idrive-apps`).
3. Поставьте **JittersCluster**. Store собирает его прямо на машине из этого репозитория (`mgu-repo.json`) и обновляет, когда растёт `version` в `apps/jitters_cluster/app.json`.
4. Откройте **JittersCluster** из меню приложений и выберите тему на вкладке Themes.

**Jitters TEST — не устанавливайте.** В том же списке Store есть второе приложение, **Jitters TEST - do not install** (`apps/jitters_test`). Это тестовая сборка владельца для проверки изменений до выпуска, а не замена JittersCluster.

**Если у вас стоит Cluster Themes или KurdBimmer Themes**, удалите их или выберите в них Off: два приложения, рисующие приборку одновременно, мешают друг другу. Настройки JittersCluster начинаются с чистого листа (у него свой id, `jitters_cluster`).

**С флешки (без интернета):** на компьютере с Node 18+:

```sh
git clone https://github.com/robertnisipeanu/mgu-store
git clone https://github.com/Jitters0/JittersCluster
cd mgu-store
node deploy/mgu-install.js usb-repo <флешка> ../JittersCluster
```

`<флешка>` — точка монтирования (`E:\` в Windows). В машине: **MGU Store → USB**. Копировать файлы на флешку руками нельзя, её должен записать `usb-repo`.

## Если что-то не так

- **Приборка чёрная или ничего не видно:** на стоящей машине нажмите **Cluster black? Restart it** вверху вкладки Themes (та же кнопка — последняя строка Settings). Приложение убирает свои слои, перезагружает блок приборки так же, как BimmerCode после кодирования (UDS ECUReset к блоку 0x60; ничего не пишет и не кодирует), и через ~20 секунд рисует тему заново.
- **BMW рисует чёрные плашки поверх темы** (M-машины, G22): включите **Leave BMW's bottom strip clear** в Settings. Тема закончится над нижней полосой BMW, и там будут родные часы, запас хода и температура.
- **Первый запуск после установки:** Alpina, Live Cockpit и Concept (самые тяжёлые для GPU приборки) заблокированы до следующего запуска приложения или машины.
- **Стрелки дёргаются или тема тормозит:** Settings → **Cluster update rate** → Light, или тема полегче.
- Последняя строка вкладки Settings пишет, что приложение делает и почему что-то не рисуется.
- **Лог приложения прямо на экране:** Settings → **Log**. Фильтры All / Cruise / Warnings, листается контроллером или пальцем. Тот же лог лежит в `/var/opt/public/oap/oap_<uid>/data/jitters_cluster.log` (по SSH).
- **Полный лог в файл (чтобы отправить целиком):** Settings → **Log**, справа вверху **Full log to file**: переключатель включает и выключает запись, **Clear** стирает файл и начинает заново. Пока запись включена, в `/var/opt/public/oap/oap_<uid>/data/jitters_cluster-full.log` идёт всё: строки приложения (и debug), SDK и console. Включённая запись переживает перезапуск и ловит следующий старт с первой строки. Больше 16 МБ файл не занимает: на 8 МБ он уходит в `jitters_cluster-full.log.1`, а прежний `.1` удаляется. Забрать одним файлом, старое сначала:

  ```sh
  ssh root@<IP ГУ> 'cat /var/opt/public/oap/oap_*/data/jitters_cluster-full.log.1 /var/opt/public/oap/oap_*/data/jitters_cluster-full.log 2>/dev/null' > jitters_cluster-full.log
  ```

  или оба файла как есть: `scp 'root@<IP ГУ>:/var/opt/public/oap/oap_*/data/jitters_cluster-full.log*' .`

Подробно о темах и настройках: [apps/jitters_cluster/README.md](apps/jitters_cluster/README.md).

## Проверка без машины

```sh
node bench/server.js        # затем http://localhost:8078
```

Эмулятор собирает приложение тем же `kit/tools/build.py`, что и Store, и рисует приборку в браузере на имитированных данных. В Windows нужно `BENCH_PYTHON=python`.

Центральный экран (страница приложения, как на мультимедиа) показывает второй эмулятор, с нажатиями мышью:

```sh
node kit/tools/emu.js jitters_cluster     # затем http://localhost:8077
``` Подробнее: [bench/README.md](bench/README.md), [docs/DEVELOPING.md](docs/DEVELOPING.md).

## Use at your own risk

Это стороннее приложение для головного устройства, не от BMW. Ставите на свой риск. Темы KurdBimmer автор проверял на G20, темы Cluster Themes — на X3 M40i и других машинах из issues в bimmer-lab/apps. JittersCluster как целое на машине ещё не проверен: всё, что здесь описано, проверено только в эмуляторе. Кнопка перезагрузки посылает щитку одну диагностическую команду (ECUReset) и работает только на стоящей машине.

## Лицензии

MIT: © bimmer-lab, © FDX100, © vucko-adv, © Jitters (см. [LICENSE](LICENSE)). Сторонние части (MGU App Kit, клиент cluster-render под MPL 2.0, шрифты под SIL OFL) перечислены в [apps/jitters_cluster/NOTICE](apps/jitters_cluster/NOTICE). Логотипы BMW, M, i и ALPINA приложение не содержит.
