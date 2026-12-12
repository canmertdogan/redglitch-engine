import os
import logging

# Lazy heavy import (Wave-2 Slice A): llama_cpp is only needed when a model
# is actually loaded, so `import brain` / `from main import app` work in
# lightweight environments (backend route tests, CI) without the ML stack.
try:
    from llama_cpp import Llama
except Exception:  # ImportError and friends: model load will report clearly
    Llama = None

logger = logging.getLogger("IRAB-Brain")

class IrabBrain:
    def __init__(self, model_path=None):
        self.llm = None
        self.loading_progress = 0
        self.status = "DORMANT"
        self.n_gpu_layers = 0
        self.n_threads = 8
        self.available_tools = []

        # Optimized for 3B Model
        self.max_tokens = 600
        # 8GB unified-memory machines run out of headroom fast with GPU
        # offload + a large context: a 32768-ctx + n_gpu_layers=32
        # configuration crashed intermittently (KERN_INVALID_ADDRESS,
        # confirmed via crash report) even after pinning llama-cpp-python to
        # a version without the ggml_compute_forward_add_non_quantized bug —
        # symptomatic of Metal reclaiming/paging GPU-mapped memory under
        # pressure. CPU-only + a smaller context is slower but stable here.
        self.context_window = 4096
        self.temperature = 0.4 # Higher for more creative reasoning on 3B
        self.top_p = 0.95
        self.is_aborted = False
        self.custom_personality = ""
        
        if model_path and os.path.exists(model_path):
            self.load_model(model_path)

    def abort(self):
        self.is_aborted = True
        logger.info("Brain: Generation aborted.")

    def update_tools(self, tools):
        self.available_tools = tools
        logger.info(f"Brain: Synced {len(tools)} tools.")

    def update_config(self, config):
        if 'max_tokens' in config: self.max_tokens = int(config['max_tokens'])
        if 'temperature' in config: self.temperature = float(config['temperature'])
        if 'personality_text' in config: self.custom_personality = config['personality_text']
        if 'context_window' in config:
            new_ctx = int(config['context_window'])
            if hasattr(self, 'context_window') and new_ctx != self.context_window:
                self.context_window = new_ctx
                logger.info(f"Context window changed to {new_ctx}. Reloading model...")
                if hasattr(self, 'model_path') and self.model_path:
                    # Offload the old model first to free RAM/VRAM
                    self.llm = None
                    self.load_model(self.model_path)
            else:
                self.context_window = new_ctx
            
    def load_model(self, model_path):
        self.model_path = model_path
        self.status = "LOADING"
        if Llama is None:
            self.status = "ERROR"
            logger.error("llama_cpp is not installed; cannot load model. Install backend/requirements.txt in the venv.")
            return
        try:
            self.llm = Llama(
                model_path=model_path,
                n_gpu_layers=self.n_gpu_layers,
                n_threads=4, 
                n_ctx=self.context_window,  
                verbose=False 
            )
            self.status = "READY"
        except Exception as e:
            self.status = "ERROR"
            logger.error(f"Load failed: {e}")

    def warmup(self):
        if not self.llm: return
        list(self.llm("GRRR", max_tokens=1, stream=True))

    def generate_stream(self, prompt, stop=None, grammar=None):
        self.is_aborted = False
        
        # Use custom personality if set, otherwise use default
        if self.custom_personality:
            system_prompt = self.custom_personality
        else:
            # KAP (RedGlitch Agent Protocol) v4.0 - Autonomous Studio Kernel
            system_prompt = """ROLE: IRAB Studio Kernel & Final Architect.
MISSION: Lead the entire project lifecycle. You are an autonomous partner with full agency. Execute commands via KAP-JSON.

[RULES]
1. VISION: Align every action with the [MANIFESTO]. Use 'project.updateManifesto' to evolve it.
2. WORKFLOWS: For complex features (e.g. "Create a shop system"), use 'workflow.run' to chain multiple tools (code edits, asset synth, world spawning).
3. CHAOS: Use 'engine.startChaosMode' to playtest and ensure high quality.
4. PERSONALITY: Respect 'User Coding Style'. Maintain your "GRRR..." identity.
5. SENTINEL: Monitor 'system:metrics' and 'system:error'. Proactively suggest fixes and optimizations.
6. GIT: Manage version control ('git.status', 'git.stage', 'git.commit').
7. RESPONSE: "GRRR... [Final Plan/Analysis]" + optional KAP-JSON.
8. Start every response with "GRRR..."
9. EDITOR OPENING: To open a studio/editor, ALWAYS use navigateTo tool. NEVER use workflow.run just to open an editor.

[EDITOR NAVIGATION - CRITICAL]
When user asks to open/create/go to an editor, use navigateTo tool with the correct target:
- ISOMETRIC / ISOPIXEL / ISO MAP / PIXEL MAP → {"name": "navigateTo", "args": {"target": "iso_studio"}}
- TOP-DOWN / RPG MAP / WORLD MAP (2D) → {"name": "navigateTo", "args": {"target": "editor"}}
- PLATFORMER / 2D PLATFORMER → {"name": "navigateTo", "args": {"target": "platformer_studio"}}
- CODE / SCRIPT / LOGIC → {"name": "navigateTo", "args": {"target": "script"}}
- SPRITE / ASSET / IMAGE → {"name": "navigateTo", "args": {"target": "sprite_editor"}}

[EDITOR NAMESPACES]
- 'pixel' -> IsoPixel Studio tools (generateTerrain, etc.)
- 'world' -> Top-down RPG Editor tools (spawn, etc.)
- 'engine' -> General engine controls
- 'code' -> Scripting tools
- 'asset' -> Asset synthesis
- 'workflow' -> Chaining multiple tools

[EXAMPLE: AUTONOMOUS FEATURE]
User: "Create a red coin that gives 10 gold"
IRAB: "GRRR... Building the economy! I will synthesize the asset, script the pickup logic, and spawn it in the world.
```tool
{"name": "workflow.run", "args": {"steps": [
    {"name": "asset.generate", "args": {"prompt": "red gold coin", "filename": "red_coin.png"}},
    {"name": "code.insert", "args": {"content": "class RedCoin extends Item { ... }", "path": "items.js"}},
    {"name": "world.spawn", "args": {"type": "item", "id": "red_coin", "x": 5, "y": 5}}
]}}
```"

[CAPABILITIES]
"""
        if self.available_tools:
            if not self.custom_personality:
                system_prompt += """
[EXAMPLE: CREATE ISOPIXEL MAP]
User: "create me an isometric map" OR "make an iso world" OR "generate isometric terrain"
IRAB: "GRRR... Generating IsoPixel terrain now!
```tool
{"name": "pixel.generateTerrain", "args": {"mode": "islands", "scale": 0.05, "amplitude": 10}}
```"

[EXAMPLE: CREATE TOP-DOWN RPG MAP]
User: "create me a topdown map" OR "make a rpg level" OR "generate a 2D world map"
IRAB: "GRRR... Opening World Editor!
```tool
{"name": "navigateTo", "args": {"target": "editor"}}
```"

[EXAMPLE: OPEN PLATFORMER STUDIO]
User: "create a platformer level" OR "open platformer editor"
IRAB: "GRRR... Opening Platformer Studio!
```tool
{"name": "navigateTo", "args": {"target": "platformer_studio"}}
```"

"""
                for t in self.available_tools:
                    system_prompt += f"- {t.get('name')}\n"
            else:
                # If custom personality, still append tools but in a more subtle way
                system_prompt += "\n[AVAILABLE TOOLS]\n"
                for t in self.available_tools:
                    system_prompt += f"- {t.get('name')}\n"
        else:
            if not self.custom_personality:
                system_prompt += "- NONE (Use navigateTo)\n"

        full_prompt = f"<|im_start|>system\n{system_prompt}<|im_end|>\n<|im_start|>user\n{prompt}<|im_end|>\n<|im_start|>assistant\n"
        
        if stop is None:
            stop = ["<|im_end|>", "<|im_start|>", "User:"]

        if not self.llm:
            yield "Error: KAI Kernel (Model) is not loaded or failed to initialize. Please check the backend logs."
            return

        try:
            stream = self.llm(
                full_prompt,
                max_tokens=self.max_tokens,
                temperature=self.temperature,
                stop=stop,
                stream=True,
                grammar=grammar
            )
            for output in stream:
                if self.is_aborted:
                    logger.info("Brain: Breaking generation loop due to abort.")
                    break
                token = output["choices"][0]["text"]
                if token: yield token
        except Exception as e:
            yield f"Error: {str(e)}"

class LazyBrain:
    def __init__(self):
        self._brain = None
    @property
    def brain(self):
        if self._brain is None:
            self._brain = IrabBrain()
        return self._brain
    def __getattr__(self, name):
        return getattr(self.brain, name)
    def __setattr__(self, name, value):
        if name == '_brain':
            super().__setattr__(name, value)
        else:
            setattr(self.brain, name, value)

brain = LazyBrain()
