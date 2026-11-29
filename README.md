# Reqroot

AI-powered job ad analyzer: wklejasz link do ogłoszenia, a dostajesz podstronę z rozbiorem wymagań, technologii, obowiązków, widełek i planem nauki pod rozmowę.

## Start

```bash
cp .env.example .env.local   # uzupełnij zmienne
npm install
# Migracje: na Vercelu uruchamiają się same przy buildzie produkcyjnym.
npm run db:migrate           # lokalnie, wymaga DATABASE_URL
npm run dev
```

Sprawdzenie przed PR: `npx tsc --noEmit && npm test && npm run lint && npm run build`

## Dokumentacja
- [Case study #1: rdzeń analizatora](docs/case-study-01-core.md): architektura, bezpieczeństwo, cache, rate limiting i jak to odtworzyć samemu.
- [Case study #2: wymienny dostawca LLM (DeepSeek + Anthropic)](docs/case-study-02-llm-provider.md)
- [Case study #3: migracje bazy bez terminala](docs/case-study-03-migrations.md)
- [Case study #4: bogatsze treści, pogłębienie na żądanie, historia](docs/case-study-04-deep-dive.md)
- [Case study #5: czytelność analizy](docs/case-study-05-readability.md)
- [Case study #6: trening, quiz z oceną AI i fiszki](docs/case-study-06-training.md)
- [Case study #7: research firmy ze źródłami](docs/case-study-07-company-research.md)
- [Case study #8: ciemny motyw i wygląd ze strony domowej](docs/case-study-08-theme.md)

## Licencja
AGPL-3.0
