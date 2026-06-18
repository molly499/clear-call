# ClearCall — Decision Intelligence Engine

An AI-powered multi-turn decision tool that interviews you, scans for cognitive biases, stress-tests your options, and delivers a decisive verdict — powered by **Llama 3.3 70B via Groq**.

---

## Project Structure

```
clearcall/
├── app.py                  # Flask backend + Groq API logic
├── requirements.txt
├── templates/
│   └── index.html          # Single-page UI
└── static/
    ├── css/
    │   └── style.css
    └── js/
        └── app.js          # Frontend state machine + API calls
```

---

## Setup

### 1. Clone the repo

```bash
git clone https://github.com/your-username/clearcall.git
cd clearcall
```

### 2. Install dependencies

```bash
pip install -r requirements.txt
```

### 3. Get a free Groq API key

Sign up at [console.groq.com](https://console.groq.com) — no billing or credit card required.

- Go to **API Keys** in the left sidebar
- Click **Create API Key**
- Copy the key (it starts with `gsk_...`) — it's only shown once

### 4. Set your Groq API key

```bash
# macOS / Linux
export GROQ_API_KEY="gsk_..."

# Windows (Command Prompt)
set GROQ_API_KEY=gsk_...

# Windows (PowerShell)
$env:GROQ_API_KEY="gsk_..."
```

### 5. Run the app

```bash
python app.py
```

Then open [http://localhost:5000](http://localhost:5000) in your browser.

---

## How it works

ClearCall guides you through 5 stages:

| Stage | What happens |
|---|---|
| **Understand** | AI asks sharp follow-up questions about the real stakes |
| **Values** | Extracts what you *actually* prioritise (vs what you think you do) |
| **Bias Scan** | Identifies 2–3 cognitive biases distorting your thinking |
| **Stress Test** | Runs each option against your revealed values |
| **Verdict** | Delivers a decisive recommendation + the real reason you were stuck |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Python + Flask |
| AI Model | Llama 3.3 70B (`llama-3.3-70b-versatile`) |
| AI Provider | [Groq](https://groq.com) |
| Frontend | Vanilla JS + CSS |

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `GROQ_API_KEY` | ✅ Yes | Your Groq API key from console.groq.com |
| `SECRET_KEY` | No | Flask session secret (auto-set for local dev; set this in production) |

---

## Privacy

Session data is held in Flask's server-side session (in-memory) and sent to the Groq API for processing. Nothing is written to disk or a database. When the session ends, all data is gone.

> *Your responses are sent to Llama 3.3 70B via Groq for processing and are not stored by this app.*

---