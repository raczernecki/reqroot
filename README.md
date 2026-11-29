# Reqroot

AI-powered job ad analyzer: wklejasz link do ogłoszenia, a dostajesz podstronę z rozbiorem wymagań, technologii, obowiązków, widełek i planem nauki pod rozmowę.

## Start

```bash
cp .env.example .env.local   # uzupełnij zmienne
npm install
npm run db:migrate           # wymaga DATABASE_URL
npm run dev
```

Sprawdzenie przed PR: `npx tsc --noEmit && npm test && npm run lint && npm run build`

## Dokumentacja
- [Case study #1: rdzeń analizatora](docs/case-study-01-core.md): architektura, bezpieczeństwo, cache, rate limiting i jak to odtworzyć samemu.

## Licencja
AGPL-3.0
