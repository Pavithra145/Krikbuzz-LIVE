# Krikbuzz Live
Live cricket match centre with ball-by-ball WebSocket feed, predictions, leaderboard, fan chat and Ask the match.
## Run
npm install
npm start
Open http://localhost:3000
## API
GET /api/health, POST /api/auth/signup, POST /api/auth/login, GET /api/matches, GET /api/matches/demo/balls?since=0, WS /ws?matchId=demo&since=0