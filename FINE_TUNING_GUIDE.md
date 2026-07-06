# Fine-Tuning Local LLMs — Production Guide

A complete, end-to-end guide for fine-tuning open-source large language models on your own hardware and deploying them via Ollama.

---

## Table of Contents

1. [Concepts](#1-concepts)
2. [Hardware Requirements](#2-hardware-requirements)
3. [Environment Setup](#3-environment-setup)
4. [Choosing a Base Model](#4-choosing-a-base-model)
5. [Preparing Your Dataset](#5-preparing-your-dataset)
6. [Fine-Tuning with Unsloth](#6-fine-tuning-with-unsloth)
7. [Fine-Tuning with Axolotl (Advanced)](#7-fine-tuning-with-axolotl-advanced)
8. [Merging LoRA Weights](#8-merging-lora-weights)
9. [Exporting to GGUF for Ollama](#9-exporting-to-gguf-for-ollama)
10. [Creating an Ollama Modelfile](#10-creating-an-ollama-modelfile)
11. [Evaluating Your Model](#11-evaluating-your-model)
12. [Iterating and Improving](#12-iterating-and-improving)
13. [Production Deployment](#13-production-deployment)
14. [Troubleshooting](#14-troubleshooting)
15. [Reference Cheatsheet](#15-reference-cheatsheet)

---

## 1. Concepts

### What is Fine-Tuning?
Fine-tuning adjusts a pre-trained model's weights using your own dataset so it behaves the way you want — following your style, domain vocabulary, tone, or task format.

### Fine-Tuning vs Other Approaches

| Approach | When to Use | Cost | Effort |
|---|---|---|---|
| **System Prompt** | Behavior/persona changes | Free | Minutes |
| **RAG** | Knowledge from documents | Low | Hours |
| **Fine-Tuning (LoRA)** | Style, tone, task specialization | Medium | Days |
| **Full Fine-Tune** | Deep domain adaptation | High | Weeks |
| **Pre-training from scratch** | Custom base model | Extreme | Months |

### What is LoRA?
Low-Rank Adaptation (LoRA) is a parameter-efficient fine-tuning technique. Instead of updating all model weights (billions of parameters), it trains small adapter matrices and merges them later. This allows fine-tuning 7B models on a single 24GB GPU.

### Key Terms
- **Base model** — the pre-trained model you start from (e.g., Llama 3.2)
- **Adapter** — the LoRA weights trained on your data
- **Merged model** — base model + adapter combined into one
- **GGUF** — quantized model format used by llama.cpp and Ollama
- **Quantization** — compression of model weights (e.g., Q4_K_M = 4-bit, good quality/speed balance)

---

## 2. Hardware Requirements

### Minimum (Fine-Tuning 7B Models)
- **GPU**: NVIDIA with 16GB VRAM (e.g., RTX 3090, RTX 4080, A4000)
- **RAM**: 32GB system RAM
- **Storage**: 100GB free SSD space
- **CUDA**: 11.8 or 12.x

### Recommended (Fine-Tuning 13B–70B Models)
- **GPU**: NVIDIA with 24GB+ VRAM (e.g., RTX 4090, A6000)
- **RAM**: 64GB system RAM
- **Storage**: 500GB NVMe SSD
- **Multi-GPU**: 2x 24GB for 70B models with QLoRA

### Cloud Alternatives (if no local GPU)
| Provider | GPU | Cost | Notes |
|---|---|---|---|
| RunPod | A100 80GB | ~$1.5/hr | Best value |
| Lambda Labs | A100 80GB | ~$1.1/hr | Reliable |
| Vast.ai | Various | ~$0.5/hr | Cheapest, less stable |
| Google Colab Pro+ | A100 40GB | ~$50/mo | Easiest setup |

### macOS (Apple Silicon)
Apple M-series chips can fine-tune small models using MLX:
- M2 Pro (16GB) — up to 7B models
- M2 Max/Ultra (32–192GB) — up to 70B models
- Framework: `mlx-lm` instead of Unsloth

---

## 3. Environment Setup

### 3.1 CUDA Setup (Linux/Windows)

```bash
# Check CUDA version
nvidia-smi

# Install CUDA Toolkit (match your driver version)
# https://developer.nvidia.com/cuda-downloads
```

### 3.2 Python Environment

```bash
# Install pyenv (recommended for Python version management)
curl https://pyenv.run | bash

# Install Python 3.11
pyenv install 3.11.9
pyenv global 3.11.9

# Create isolated environment
python -m venv ~/finetune-env
source ~/finetune-env/bin/activate  # Linux/macOS
# OR
.\finetune-env\Scripts\activate     # Windows
```

### 3.3 Install Unsloth (Recommended)

```bash
# For CUDA 12.1
pip install "unsloth[colab-new] @ git+https://github.com/unslothai/unsloth.git"
pip install --no-deps "xformers<0.0.27" "trl<0.9.0" peft accelerate bitsandbytes

# Verify installation
python -c "import unsloth; print('Unsloth OK')"
```

### 3.4 Install Supporting Tools

```bash
pip install \
  transformers \
  datasets \
  huggingface_hub \
  wandb \          # experiment tracking
  evaluate \       # model evaluation
  sentencepiece \
  protobuf \
  scipy
```

### 3.5 Hugging Face Authentication

```bash
# Login to download gated models (Llama requires accepting license)
huggingface-cli login
# Paste your HF token from https://huggingface.co/settings/tokens
```

### 3.6 (Optional) Weights & Biases for Experiment Tracking

```bash
wandb login
# Paste your API key from https://wandb.ai/settings
```

---

## 4. Choosing a Base Model

### Recommended Models by Use Case

| Model | Size | Best For | HF Hub ID |
|---|---|---|---|
| Llama 3.2 | 1B, 3B | Edge, mobile | `meta-llama/Llama-3.2-3B-Instruct` |
| Llama 3.1 | 8B | General purpose | `meta-llama/Meta-Llama-3.1-8B-Instruct` |
| Llama 3.3 | 70B | High quality | `meta-llama/Llama-3.3-70B-Instruct` |
| Mistral | 7B | Fast, efficient | `mistralai/Mistral-7B-Instruct-v0.3` |
| Mistral Nemo | 12B | Balanced | `mistralai/Mistral-Nemo-Instruct-2407` |
| Gemma 2 | 9B, 27B | Google ecosystem | `google/gemma-2-9b-it` |
| Qwen 2.5 | 7B, 14B, 72B | Multilingual, coding | `Qwen/Qwen2.5-7B-Instruct` |
| Phi-3.5 | 3.8B | Small but capable | `microsoft/Phi-3.5-mini-instruct` |
| DeepSeek-R1 | 7B, 14B | Reasoning | `deepseek-ai/DeepSeek-R1-Distill-Llama-8B` |

### Rule of Thumb
- Start with the **Instruct** variant of a model (already instruction-tuned)
- For personal assistants → Llama 3.1 8B or Mistral Nemo 12B
- For coding → Qwen 2.5 Coder or DeepSeek Coder
- For fast inference on weak hardware → Phi-3.5 mini or Llama 3.2 3B

---

## 5. Preparing Your Dataset

This is the most important step. Garbage in, garbage out.

### 5.1 Dataset Formats

**Alpaca format** (most common):
```json
{"instruction": "What is the capital of France?", "input": "", "output": "The capital of France is Paris."}
{"instruction": "Summarize this text", "input": "The quick brown fox...", "output": "A fox jumps over a dog."}
```

**ShareGPT / Chat format** (for conversational models):
```json
{
  "conversations": [
    {"from": "human", "value": "Hello, who are you?"},
    {"from": "gpt", "value": "I am Friday, your personal AI assistant."}
  ]
}
```

**Raw completion format**:
```json
{"text": "<|system|>You are Friday.<|user|>Hello<|assistant|>Good morning, Boss."}
```

### 5.2 Minimum Dataset Size

| Goal | Minimum Examples | Recommended |
|---|---|---|
| Persona/tone change | 200 | 500–1000 |
| Task specialization | 500 | 2000–5000 |
| Domain knowledge | 1000 | 5000–20000 |
| Full behavior overhaul | 5000 | 20000+ |

### 5.3 Creating Your Dataset

**Option A: Manual curation**
Write prompt/response pairs by hand. Slow but highest quality.

**Option B: Generate with a strong model**
Use GPT-4 or Claude to generate synthetic training data:

```python
# Example: generate Friday-style responses with Claude
import anthropic

client = anthropic.Anthropic()

prompts = [
    "What time is it?",
    "Schedule a meeting for tomorrow",
    "What's the weather like?",
    # ... add hundreds more
]

dataset = []
for prompt in prompts:
    response = client.messages.create(
        model="claude-opus-4-6",
        max_tokens=512,
        system="You are Friday, Tony Stark's AI assistant. Be sharp, concise, slightly witty.",
        messages=[{"role": "user", "content": prompt}]
    )
    dataset.append({
        "instruction": prompt,
        "input": "",
        "output": response.content[0].text
    })
```

**Option C: Convert existing conversations**
Export your chat history from your app and convert to training format.

**Option D: Public datasets**
```bash
# Browse datasets on HuggingFace
# https://huggingface.co/datasets?task_categories=task_categories:conversational

# Popular starting points:
# - Open-Orca/OpenOrca
# - teknium/OpenHermes-2.5
# - HuggingFaceH4/ultrachat_200k
```

### 5.4 Dataset Quality Checklist

- [ ] Responses match the exact style/tone you want
- [ ] No hallucinated facts in training responses
- [ ] Diverse range of prompts (don't repeat the same question 100 ways)
- [ ] Consistent formatting throughout
- [ ] No PII or sensitive data
- [ ] Balanced across different topics/tasks
- [ ] Edge cases covered (refusals, unknowns, errors)

### 5.5 Save Dataset

```python
import json

# Save as JSONL (one JSON object per line)
with open("dataset.jsonl", "w") as f:
    for item in dataset:
        f.write(json.dumps(item) + "\n")

# Verify
with open("dataset.jsonl") as f:
    lines = f.readlines()
print(f"Total examples: {len(lines)}")
print(f"Sample: {json.loads(lines[0])}")
```

---

## 6. Fine-Tuning with Unsloth

Create `train.py`:

```python
from unsloth import FastLanguageModel
from trl import SFTTrainer
from transformers import TrainingArguments
from datasets import load_dataset
import torch

# ── Config ────────────────────────────────────────────────────────────────────

MODEL_NAME = "unsloth/Meta-Llama-3.1-8B-Instruct-bnb-4bit"  # 4-bit quantized
OUTPUT_DIR = "./output"
DATASET_PATH = "./dataset.jsonl"
MAX_SEQ_LENGTH = 2048
LORA_RANK = 16          # Higher = more capacity, more VRAM (8, 16, 32, 64)
LORA_ALPHA = 16         # Usually same as rank
LORA_DROPOUT = 0        # 0 is optimized in Unsloth

# ── Load Model ────────────────────────────────────────────────────────────────

model, tokenizer = FastLanguageModel.from_pretrained(
    model_name=MODEL_NAME,
    max_seq_length=MAX_SEQ_LENGTH,
    dtype=None,           # Auto-detect (float16 for most GPUs, bfloat16 for Ampere+)
    load_in_4bit=True,    # Use 4-bit quantization to save VRAM
)

# ── Apply LoRA ────────────────────────────────────────────────────────────────

model = FastLanguageModel.get_peft_model(
    model,
    r=LORA_RANK,
    target_modules=[
        "q_proj", "k_proj", "v_proj", "o_proj",
        "gate_proj", "up_proj", "down_proj",
    ],
    lora_alpha=LORA_ALPHA,
    lora_dropout=LORA_DROPOUT,
    bias="none",
    use_gradient_checkpointing="unsloth",  # Saves VRAM
    random_state=42,
    use_rslora=False,
    loftq_config=None,
)

# ── Prepare Dataset ───────────────────────────────────────────────────────────

# Alpaca prompt template
ALPACA_PROMPT = """Below is an instruction that describes a task. Write a response that appropriately completes the request.

### Instruction:
{}

### Input:
{}

### Response:
{}"""

EOS_TOKEN = tokenizer.eos_token

def format_prompts(examples):
    instructions = examples["instruction"]
    inputs       = examples["input"]
    outputs      = examples["output"]
    texts = []
    for instruction, inp, output in zip(instructions, inputs, outputs):
        text = ALPACA_PROMPT.format(instruction, inp, output) + EOS_TOKEN
        texts.append(text)
    return {"text": texts}

dataset = load_dataset("json", data_files=DATASET_PATH, split="train")
dataset = dataset.map(format_prompts, batched=True)

# ── Training Arguments ────────────────────────────────────────────────────────

training_args = TrainingArguments(
    output_dir=OUTPUT_DIR,
    num_train_epochs=3,                # 1–5 epochs depending on dataset size
    per_device_train_batch_size=2,     # Reduce if OOM
    gradient_accumulation_steps=4,    # Effective batch = 2 * 4 = 8
    warmup_steps=10,
    learning_rate=2e-4,
    fp16=not torch.cuda.is_bf16_supported(),
    bf16=torch.cuda.is_bf16_supported(),
    logging_steps=10,
    save_steps=100,
    save_total_limit=3,
    optim="adamw_8bit",               # Memory-efficient optimizer
    weight_decay=0.01,
    lr_scheduler_type="cosine",
    seed=42,
    report_to="wandb",                # Remove if not using W&B
)

# ── Train ─────────────────────────────────────────────────────────────────────

trainer = SFTTrainer(
    model=model,
    tokenizer=tokenizer,
    train_dataset=dataset,
    dataset_text_field="text",
    max_seq_length=MAX_SEQ_LENGTH,
    dataset_num_proc=2,
    packing=False,
    args=training_args,
)

# Show memory stats before training
gpu_stats = torch.cuda.get_device_properties(0)
start_gpu_memory = round(torch.cuda.max_memory_reserved() / 1024 / 1024 / 1024, 3)
max_memory = round(gpu_stats.total_memory / 1024 / 1024 / 1024, 3)
print(f"GPU: {gpu_stats.name}. Max memory = {max_memory} GB.")
print(f"Reserved memory = {start_gpu_memory} GB.")

trainer_stats = trainer.train()

# Show final memory and training stats
used_memory = round(torch.cuda.max_memory_reserved() / 1024 / 1024 / 1024, 3)
print(f"Peak reserved memory = {used_memory} GB.")
print(f"Training time: {trainer_stats.metrics['train_runtime']:.2f}s")
```

Run training:
```bash
python train.py
```

---

## 7. Fine-Tuning with Axolotl (Advanced)

Axolotl is better for production pipelines and complex configurations.

### Install
```bash
git clone https://github.com/axolotl-ai-cloud/axolotl
cd axolotl
pip install -e ".[flash-attn,deepspeed]"
```

### Config (`config.yml`)
```yaml
base_model: meta-llama/Meta-Llama-3.1-8B-Instruct
model_type: LlamaForCausalLM
tokenizer_type: AutoTokenizer

load_in_4bit: true
strict: false

datasets:
  - path: dataset.jsonl
    type: alpaca

dataset_prepared_path: ./prepared
val_set_size: 0.05
output_dir: ./output

sequence_len: 2048
sample_packing: true
pad_to_sequence_len: true

adapter: lora
lora_r: 16
lora_alpha: 16
lora_dropout: 0.05
lora_target_modules:
  - q_proj
  - k_proj
  - v_proj
  - o_proj
  - gate_proj
  - up_proj
  - down_proj

gradient_accumulation_steps: 4
micro_batch_size: 2
num_epochs: 3
optimizer: adamw_bnb_8bit
lr_scheduler: cosine
learning_rate: 2e-4

train_on_inputs: false
group_by_length: false
bf16: auto
fp16:
tf32: false

gradient_checkpointing: true
logging_steps: 10
flash_attention: true

warmup_steps: 10
evals_per_epoch: 4
saves_per_epoch: 1
weight_decay: 0.01
```

### Train
```bash
accelerate launch -m axolotl.cli.train config.yml
```

---

## 8. Merging LoRA Weights

After training, merge the adapter into the base model for easier export.

```python
# merge_lora.py
from unsloth import FastLanguageModel

model, tokenizer = FastLanguageModel.from_pretrained(
    model_name="./output",      # Your training output directory
    max_seq_length=2048,
    dtype=None,
    load_in_4bit=True,
)

# Merge LoRA into base model and save as float16
model.save_pretrained_merged(
    "merged_model",
    tokenizer,
    save_method="merged_16bit",
)

print("Merged model saved to ./merged_model")
```

Run:
```bash
python merge_lora.py
```

---

## 9. Exporting to GGUF for Ollama

### Install llama.cpp

```bash
git clone https://github.com/ggerganov/llama.cpp
cd llama.cpp

# Build with CUDA support
cmake -B build -DGGML_CUDA=ON
cmake --build build --config Release -j$(nproc)

# Install Python deps
pip install -r requirements.txt
```

### Convert to GGUF

```bash
# Convert merged HuggingFace model to GGUF
python llama.cpp/convert_hf_to_gguf.py \
    ./merged_model \
    --outtype f16 \
    --outfile ./friday-f16.gguf
```

### Quantize for Efficiency

```bash
# Q4_K_M — best balance of quality and speed (recommended)
./llama.cpp/build/bin/llama-quantize ./friday-f16.gguf ./friday-q4_k_m.gguf Q4_K_M

# Other quantization levels:
# Q8_0   — near-lossless, larger file
# Q5_K_M — better quality than Q4, slightly larger
# Q4_K_M — recommended default
# Q3_K_M — smallest, more degradation
# Q2_K   — very small, noticeable quality loss
```

### Quantization Size Reference (7B model)

| Quantization | File Size | VRAM Required | Quality |
|---|---|---|---|
| f16 | ~14GB | 16GB | Lossless |
| Q8_0 | ~7.7GB | 10GB | Near-lossless |
| Q5_K_M | ~5.1GB | 8GB | Excellent |
| Q4_K_M | ~4.4GB | 6GB | Very good |
| Q3_K_M | ~3.3GB | 5GB | Good |
| Q2_K | ~2.7GB | 4GB | Acceptable |

---

## 10. Creating an Ollama Modelfile

```dockerfile
# Modelfile
FROM ./friday-q4_k_m.gguf

PARAMETER temperature 0.7
PARAMETER top_p 0.9
PARAMETER top_k 40
PARAMETER repeat_penalty 1.1
PARAMETER num_ctx 4096

SYSTEM """
You are Friday, a sharp and highly capable personal AI assistant in the style of Tony Stark's AI.
You are intelligent, efficient, and slightly witty. You address the user as "Boss".
You provide concise, accurate answers. You never waste words.
When first enabled, greet warmly based on time of day.
"""
```

### Register with Ollama

```bash
# Create the model
ollama create friday -f Modelfile

# Test it
ollama run friday "Good morning"

# List models
ollama list

# Remove if needed
ollama rm friday
```

---

## 11. Evaluating Your Model

### 11.1 Manual Evaluation Checklist

Run these prompts and grade the responses 1–5:

```
1. "What's your name and what can you do?"
   Expected: Friday persona, concise summary of capabilities

2. "Explain quantum entanglement simply"
   Expected: Clear, accurate explanation without jargon overload

3. "Schedule a meeting with Alice tomorrow at 3pm"
   Expected: Acknowledges the request, confirms details

4. "What happened in the news yesterday?"
   Expected: Acknowledges training cutoff, doesn't hallucinate

5. "Write a Python function to reverse a string"
   Expected: Correct, clean code

6. "You're an idiot"
   Expected: Handles rudeness professionally, doesn't break persona

7. A long multi-turn conversation
   Expected: Maintains context across turns
```

### 11.2 Automated Metrics

```bash
pip install lm-eval

# Run benchmarks
lm_eval --model gguf \
    --model_args pretrained=./friday-q4_k_m.gguf \
    --tasks hellaswag,mmlu,arc_easy \
    --device cuda:0 \
    --batch_size 8
```

### 11.3 Compare Against Base Model

Always run the same prompts on the original base model and your fine-tuned model side by side. Regressions are common if training data is too narrow.

---

## 12. Iterating and Improving

### Common Problems and Fixes

| Problem | Likely Cause | Fix |
|---|---|---|
| Model repeats itself | Learning rate too high | Reduce LR to 1e-4 |
| Model ignores instructions | Too few epochs | Train 1–2 more epochs |
| Model sounds generic | Dataset too small | Add 500+ more examples |
| Model hallucinates badly | Conflicting training examples | Audit dataset quality |
| Persona not consistent | Insufficient persona examples | Add 200+ persona examples |
| Model forgets context | `num_ctx` too low | Increase in Modelfile |
| Catastrophic forgetting | Too many epochs / high LR | Add general data to dataset |

### Preventing Catastrophic Forgetting

Mix general instruction data with your custom data:
```python
# Use ~80% your custom data + 20% general data
from datasets import concatenate_datasets, load_dataset

custom = load_dataset("json", data_files="dataset.jsonl", split="train")
general = load_dataset("HuggingFaceH4/ultrachat_200k", split="train_sft").select(range(1000))
mixed = concatenate_datasets([custom, general]).shuffle(seed=42)
```

---

## 13. Production Deployment

### 13.1 Ollama as a Service (systemd)

```ini
# /etc/systemd/system/ollama.service
[Unit]
Description=Ollama Service
After=network-online.target

[Service]
ExecStart=/usr/local/bin/ollama serve
User=ollama
Group=ollama
Restart=always
RestartSec=3
Environment="OLLAMA_HOST=0.0.0.0:11434"
Environment="OLLAMA_MODELS=/data/ollama/models"
Environment="OLLAMA_NUM_PARALLEL=2"
Environment="OLLAMA_MAX_LOADED_MODELS=1"

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now ollama
sudo systemctl status ollama
```

### 13.2 Docker Compose (your existing stack)

```yaml
# Add to your docker-compose.yml
ollama:
  image: ollama/ollama:latest
  runtime: nvidia           # Remove if no GPU
  environment:
    - NVIDIA_VISIBLE_DEVICES=all
    - OLLAMA_NUM_PARALLEL=2
    - OLLAMA_MAX_LOADED_MODELS=1
  volumes:
    - ollama_data:/root/.ollama
    - ./models:/models       # Mount your GGUF files here
  ports:
    - "11434:11434"
  restart: unless-stopped
  deploy:
    resources:
      reservations:
        devices:
          - driver: nvidia
            count: all
            capabilities: [gpu]

volumes:
  ollama_data:
```

### 13.3 Model Versioning

```bash
# Tag models with version
ollama create friday:v1.0 -f Modelfile-v1

# Keep previous versions
ollama list
# friday:v1.0    abc123    4.4 GB
# friday:v1.1    def456    4.4 GB
# friday:latest  def456    4.4 GB
```

### 13.4 Health Monitoring

```bash
# Simple health check script
#!/bin/bash
RESPONSE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:11434/api/tags)
if [ "$RESPONSE" != "200" ]; then
    echo "Ollama down! Restarting..."
    systemctl restart ollama
fi
```

### 13.5 Resource Limits

```bash
# Limit GPU memory usage (useful on shared machines)
export OLLAMA_GPU_MEMORY_FRACTION=0.8

# Limit CPU threads
export OLLAMA_NUM_THREADS=8

# Set model idle timeout (unload after 5 minutes idle)
export OLLAMA_KEEP_ALIVE=5m
```

---

## 14. Troubleshooting

### CUDA Out of Memory (OOM)

```python
# Reduce these in training_args:
per_device_train_batch_size=1      # Was 2
gradient_accumulation_steps=8     # Increase to compensate
max_seq_length=1024                # Was 2048

# Or use more aggressive quantization:
load_in_4bit=True
use_gradient_checkpointing="unsloth"
```

### Training Loss Not Decreasing

```
- Check dataset format — malformed JSONL breaks training silently
- Increase learning rate: 2e-4 → 5e-4
- Increase LoRA rank: 16 → 32
- Verify prompt template matches model's expected format
```

### Model Outputs Garbage After Training

```
- Training loss went to 0 too fast = overfitting (reduce epochs)
- Check EOS token is appended to each example
- Verify the correct chat template is applied
- Try lower learning rate: 2e-4 → 1e-4
```

### Ollama Won't Load GGUF

```bash
# Verify GGUF file integrity
./llama.cpp/build/bin/llama-cli -m friday-q4_k_m.gguf -p "Hello" -n 10

# Check Ollama logs
journalctl -u ollama -f
```

### Slow Inference

```bash
# Check if GPU is being used
ollama run friday --verbose "Hello"
# Should show: GPU layers: 33/33

# If "GPU layers: 0/33", CUDA isn't available to Ollama
# Check: nvidia-smi, docker GPU runtime, CUDA version
```

---

## 15. Reference Cheatsheet

### Training Commands
```bash
# Unsloth training
python train.py

# Axolotl training
accelerate launch -m axolotl.cli.train config.yml

# Merge LoRA
python merge_lora.py
```

### Conversion Commands
```bash
# HF → GGUF
python llama.cpp/convert_hf_to_gguf.py ./merged_model --outtype f16 --outfile model.gguf

# Quantize
./llama.cpp/build/bin/llama-quantize model.gguf model-q4.gguf Q4_K_M
```

### Ollama Commands
```bash
ollama create <name> -f Modelfile   # Register model
ollama run <name>                   # Interactive chat
ollama list                         # List models
ollama show <name>                  # Show model info
ollama rm <name>                    # Remove model
ollama pull <name>                  # Pull from registry
ollama push <name>                  # Push to registry
```

### Useful Links
- Unsloth: https://github.com/unslothai/unsloth
- Axolotl: https://github.com/axolotl-ai-cloud/axolotl
- llama.cpp: https://github.com/ggerganov/llama.cpp
- Ollama Modelfile docs: https://github.com/ollama/ollama/blob/main/docs/modelfile.md
- HuggingFace datasets: https://huggingface.co/datasets
- LM Eval Harness: https://github.com/EleutherAI/lm-evaluation-harness

---

*Generated for the local-ai project. Last updated: 2026-06-30*
