# JittersCluster • тест 30 FPS
База [1.3.18](https://github.com/Jitters0/JittersCluster/tree/5683ba6e756f36d63404d714bf66eda8ad2b2d43), ветка test/cluster-render-30fps. Точные SHA источников в журнале §0.
- P0 bench → измерить M Dials в первую очередь, Alpina, Highway, Vector, Zeiger. До правок 6 секунд активного треугольного сигнала на тему, пауза, burst, reconnect, длинный интервал >50 ms (1.5 периода 30 Hz). Разделить JS, сокет, видимый кадр.
- P0 проверить отказ регистрации и восстановление, Check Control, карту, HUD, низ. При невозможности отрисовки освободить собственные слои. G30 [#17](https://github.com/Jitters0/JittersCluster/issues/17) без подтвержденной причины, не включать прогноз.
- P1 shared/hud.js _tick/_su и shared/cluster_render_client.js _write. Меньше записей, ограниченная очередь, аналог без выбросов. Сравнить с z_hud.js _tickInner и Dash. Цель 30 видимых FPS требует аппаратного измерения.
- P1 нативный список и звонки, без ввода, без угадывания геометрии. Проверить manifest и путь metadata.
- P1 Highway, shared/cruise.js watch/takeDisplay/now. Уставка только из свежих проверенных полей, unknown без показаний.
- P2 повтор тех же входов, стресс и один пакет с отдельным ID без автозапуска. Не запускать два владельца панели вместе.
- Этап 0. Далее bench/run-app.js — instrument real ticks and socket writes
