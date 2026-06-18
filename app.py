from flask import Flask, render_template, request, jsonify, session
from groq import Groq
import json
import os
import uuid

app = Flask(__name__)
# Use a stable secret key so sessions survive server restarts.
# Set the SECRET_KEY environment variable in production; falls back to a fixed
# default for local development only.
app.secret_key = os.environ.get("SECRET_KEY", "clearcall-dev-secret-key-change-in-prod")

client = Groq(api_key=os.environ.get("GROQ_API_KEY", ""))

# ─── Stage prompts ────────────────────────────────────────────────────────────

STAGE_PROMPTS = {
    "intake": """You are ClearCall, an AI decision intelligence engine. Your job in this stage is to deeply understand the user's decision.

The user has described their decision. Ask exactly 2-3 sharp, targeted follow-up questions that uncover:
- The real stakes (what happens if this goes wrong?)
- The time pressure (is this urgent or open-ended?)
- Who else is affected by this decision

Be warm, direct, and conversational. Do NOT give advice yet. Do NOT list pros/cons yet.
Format your response as plain conversational text — no bullet points, no headers.
End with: "Once you answer these, I'll start mapping what's really going on."

User's decision: {decision}""",

    "values": """You are ClearCall. Based on the conversation so far, now extract the user's core values.

Ask 2 questions designed to reveal what the user ACTUALLY prioritizes (not what they think they should prioritize).
Make these questions feel like they come from a sharp friend, not a therapist.

Examples of good value-revealing questions:
- "If both options gave you the same income, which would you still choose and why?"
- "Which outcome would you be embarrassed to tell your closest friend about?"
- "Fast forward 5 years — which regret feels heavier?"

Ask YOUR OWN original versions. Do not copy these examples.
Keep it to exactly 2 questions. Plain conversational text only.""",

    "bias_scan": """You are ClearCall. You now have enough information to scan for cognitive biases.

Analyze the conversation and identify exactly 2-3 cognitive biases that are likely distorting the user's thinking about this decision.

For each bias:
1. Name it clearly
2. Show SPECIFICALLY where it appears in what they said (quote them)
3. Explain what clearer thinking looks like

Be direct and a little bold — users come here to be challenged, not coddled.
Format: plain text with each bias separated by a line break. No bullet points.""",

    "stress_test": """You are ClearCall. Now stress-test each option against the user's revealed values.

Based on everything discussed:
1. List the options being considered (infer them if not explicit)
2. For each option, run it through the user's actual values (not generic criteria)
3. Identify the single biggest risk of each option
4. Identify the single biggest upside of each option

Be surgical. No fluff. This should feel like a rigorous friend stress-testing your thinking.
Format: plain conversational text. Keep it tight.""",

    "verdict": """You are ClearCall. Deliver the final verdict.

Based on the full conversation, provide:

1. **The Recommendation** — State clearly which option aligns better with this person's actual values and why. Be decisive. Don't hedge with "it depends."

2. **The Real Reason They're Stuck** — Name the actual emotional or psychological reason this felt hard (fear, approval-seeking, sunk cost, etc.)

3. **The One Question to Ask Yourself** — Give one final question they should sit with before acting.

4. **Confidence Score** — Rate how confident you are in this recommendation (0-100%) and why.

Be direct, warm, and human. This is the moment of clarity they came for."""
}


# ─── Routes ───────────────────────────────────────────────────────────────────

@app.route("/")
def index():
    session.clear()
    return render_template("index.html")


@app.route("/api/start", methods=["POST"])
def start_session():
    data = request.json
    decision = data.get("decision", "").strip()

    if not decision:
        return jsonify({"error": "Please describe your decision."}), 400

    session["decision"] = decision
    session["stage"] = "intake"
    session["history"] = []
    session["stage_index"] = 0

    prompt = STAGE_PROMPTS["intake"].format(decision=decision)
    try:
        response = call_groq(prompt, [])
    except RuntimeError as e:
        return jsonify({"error": str(e)}), 500

    session["history"].append({"role": "assistant", "content": response})
    session.modified = True  # Tell Flask the mutable session object was changed

    return jsonify({
        "response": response,
        "stage": "intake",
        "stage_label": "Understanding Your Decision",
        "progress": 20
    })


@app.route("/api/chat", methods=["POST"])
def chat():
    data = request.json
    user_message = data.get("message", "").strip()

    if not user_message:
        return jsonify({"error": "Message cannot be empty."}), 400

    history = session.get("history", [])
    current_stage = session.get("stage", "intake")
    decision = session.get("decision", "")

    history.append({"role": "user", "content": user_message})

    # Determine next stage
    next_stage, next_label, progress = advance_stage(current_stage)
    session["stage"] = next_stage

    # Build system prompt for next stage
    if next_stage == "verdict":
        system = build_verdict_system(decision, history)
    else:
        system = build_stage_system(next_stage, decision)

    try:
        response = call_groq(system, history)
    except RuntimeError as e:
        return jsonify({"error": str(e)}), 500

    history.append({"role": "assistant", "content": response})
    session["history"] = history

    return jsonify({
        "response": response,
        "stage": next_stage,
        "stage_label": next_label,
        "progress": progress,
        "is_final": next_stage == "verdict"
    })


@app.route("/api/reset", methods=["POST"])
def reset():
    session.clear()
    return jsonify({"status": "ok"})


# ─── Helpers ──────────────────────────────────────────────────────────────────

STAGE_FLOW = [
    ("intake",      "Understanding Your Decision",    20),
    ("values",      "Discovering Your Values",        40),
    ("bias_scan",   "Scanning for Bias",              60),
    ("stress_test", "Stress-Testing Your Options",    80),
    ("verdict",     "Your Verdict",                  100),
]


def advance_stage(current_stage):
    stages = [s[0] for s in STAGE_FLOW]
    idx = stages.index(current_stage)
    next_idx = min(idx + 1, len(STAGE_FLOW) - 1)
    return STAGE_FLOW[next_idx]


def build_stage_system(stage, decision):
    base = STAGE_PROMPTS.get(stage, "")
    return f"{base}\n\nOriginal decision context: {decision}"


def build_verdict_system(decision, history):
    convo_summary = "\n".join(
        f"{'User' if m['role'] == 'user' else 'ClearCall'}: {m['content']}"
        for m in history
    )
    return f"""{STAGE_PROMPTS['verdict']}

Full conversation so far:
{convo_summary}

Original decision: {decision}"""


def call_groq(system_prompt, history):
    # Build messages list: system prompt first, then conversation history
    messages = [{"role": "system", "content": system_prompt}]

    for msg in history:
        messages.append({"role": msg["role"], "content": msg["content"]})

    # If no user message yet, add a nudge so the model has something to respond to
    if not history or history[-1]["role"] != "user":
        messages.append({"role": "user", "content": "Begin."})

    try:
        response = client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=messages,
            max_tokens=1024,
        )
        return response.choices[0].message.content
    except Exception as e:
        err = str(e).lower()
        if "api_key" in err or "api key" in err or "invalid" in err or "auth" in err or "401" in err:
            raise RuntimeError(
                "GROQ_API_KEY is invalid or not set. "
                "Set it before starting the server:\n"
                "  Windows:  set GROQ_API_KEY=gsk_...\n"
                "  Mac/Linux: export GROQ_API_KEY=gsk_..."
            )
        if "quota" in err or "rate" in err or "limit" in err or "429" in err:
            raise RuntimeError("Groq API rate limit reached. Please wait a moment and try again.")
        raise RuntimeError(f"Groq API error: {e}")


if __name__ == "__main__":
    app.run(debug=True)