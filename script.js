<script>

// ===== DETECÇÃO DE PLATAFORMA E RELOAD =====
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
const isReload = performance && performance.navigation && performance.navigation.type === 1;

// ===== CONFIGURAÇÃO E INICIALIZAÇÃO =====
const firebaseConfig = {
  apiKey: "AIzaSyAE8AgqS_rpQygvmO6ugTX5yQSjQDwJ0vk",
  authDomain: "smamus3d.firebaseapp.com",
  databaseURL: "https://smamus3d-default-rtdb.firebaseio.com",
  projectId: "smamus3d",
  storageBucket: "smamus3d.firebasestorage.app",
  messagingSenderId: "951385126549",
  appId: "1:951385126549:web:c80ed059acdf45bdcc8d9c",
  measurementId: "G-H52V7SLBGE"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.database();



// === AUTENTICAÇÃO ANÔNIMA AUTOMÁTICA PARA VIEWER ===
firebase.auth().onAuthStateChanged(user => {
  if (!user) {
    firebase.auth().signInAnonymously()
      .then(() => {
        console.log("Autenticado anonimamente como viewer.");
      })
      .catch(err => {
        console.error("Falha na autenticação anônima:", err);
      });
  } else {
    console.log("Usuário autenticado:", user.uid);
  }
});

// ===== VARIÁVEIS GLOBAIS =====
const canvas = document.getElementById("renderCanvas");
let engine = new BABYLON.Engine(canvas, true);
let scene, camera;
let vagas = [];
let vagaSelecionada = null;
let currentTool = 'select';
let role = "viewer";
let nextVagaNumber = 1;
let pendingPosition = null;
let carroCounter = 0;
let easterEggToggle = false;
let vagasListener = null;

// ===== CONTROLE DE EDIÇÃO =====
let isEditingMode = false;
let isCtrlPressed = false;
let originalVagaState = null;
let isDragging = false;
let lastPointerPosition = null;
let cameraWasAttached = true;

// ===== CONTROLE DE CÂMERA =====
let isCameraLocked = false;
let savedCameraState = null;
let isMobile = false;

// ===== CONSTANTES =====
const PARKING_MODEL_FILE = "modelo.glb";
const CAR_BASE_URL = "https://linckrafael.github.io/novosCarros/";
const CAR_MODELS = ["car2.glb","car4.glb","car5.glb","car6.glb","car9.glb"];
const VAGA_LARGURA = 4.0;
const VAGA_COMPRIMENTO = 8.0;
const VAGA_ALTURA = 2.0;
const MARGEM_ESCALA = 0.95;

// ===== SUPORTE PARA PASSIVE LISTENERS =====
const supportsPassive = (() => {
  let passiveSupported = false;
  try {
    const options = {
      get passive() {
        passiveSupported = true;
        return false;
      }
    };
    window.addEventListener("test", null, options);
    window.removeEventListener("test", null, options);
  } catch(err) {}
  return passiveSupported;
})();

// ===== SISTEMA DE NOTIFICAÇÕES =====
class NotificationSystem {
  static show(message, type = 'info', duration = 3000) {
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.innerHTML = `
      <div style="display: flex; align-items: center; gap: 12px;">
        <i class="fas fa-${this.getIcon(type)}"></i>
        <span>${message}</span>
      </div>
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => notification.classList.add('show'), 100);
    setTimeout(() => {
      notification.classList.remove('show');
      setTimeout(() => notification.remove(), 300);
    }, duration);
  }
  
  static getIcon(type) {
    const icons = {
      success: 'check-circle',
      error: 'exclamation-circle',
      warning: 'exclamation-triangle',
      info: 'info-circle'
    };
    return icons[type] || 'info-circle';
  }
}

// ===== INICIALIZAÇÃO DA CENA =====
function initializeScene() {
  // Otimizações específicas para iOS
  if (isIOS) {
    console.log("iOS detectado - aplicando otimizações");
    
    // Recria engine com opções otimizadas
    engine.dispose();
    engine = new BABYLON.Engine(canvas, false, {
      preserveDrawingBuffer: false,
      stencil: false,
      antialias: false,
      powerPreference: "low-power"
    }, false);
    
    // Limita FPS
    engine.targetFps = 30;
    engine.setHardwareScalingLevel(2);
  }
  
  scene = new BABYLON.Scene(engine);
  
  // Otimizações adicionais para iOS
  if (isIOS) {
    scene.autoClear = false;
    scene.autoClearDepthAndStencil = false;
    scene.maxSimultaneousLights = 2;
    
    // Garbage collection mais agressivo
    scene.registerBeforeRender(() => {
      if (Math.random() < 0.01) {
        scene.cleanCachedTextureBuffer();
      }
    });
  }
  
  // Detectar se é mobile
  isMobile = ("ontouchstart" in window) || navigator.maxTouchPoints > 0 || window.innerWidth <= 1024;
  
  // Câmera mais intuitiva
  if (isMobile) {
    camera = new BABYLON.ArcRotateCamera(
      "mobileCam",
      BABYLON.Tools.ToRadians(158),
      BABYLON.Tools.ToRadians(55),
      550,
      new BABYLON.Vector3(-115, 10, -27),
      scene
    );

    camera.attachControl(canvas, true);
    camera.pinchToPanMaxDistance = 50;
    camera.panningSensibility = 8;
    camera.angularSensibilityX = 3000;
    camera.angularSensibilityY = 3000;
    camera.pinchPrecision = 5;
    camera.wheelPrecision = 50;

    camera.lowerBetaLimit = BABYLON.Tools.ToRadians(0.1);
    camera.upperBetaLimit = BABYLON.Tools.ToRadians(85);
    camera.lowerRadiusLimit = 1;
    camera.upperRadiusLimit = 600;
    camera.panningSensibility = 40;
    camera.panningInertia = 0.8;
    camera.panningDistanceLimit = 1000;

    scene.registerBeforeRender(() => {
      if (camera.target.y < 0) {
        camera.target.y = 0;
      }
    });

    camera.inertia = 0.7;
    camera.panningInertia = 0.6;
  } else {
    camera = new BABYLON.UniversalCamera("desktopCam", new BABYLON.Vector3(28, 80, -15), scene);
    camera.rotation.x = Math.PI / 5;
    camera.rotation.y = 10.6;
    camera.keysUp.push(87);
    camera.keysDown.push(83);
    camera.keysLeft.push(65);
    camera.keysRight.push(68);
    camera.speed = 3;
    camera.angularSensibility = 2000;
    camera.inputs.addMouseWheel();
    camera.wheelPrecision = 50;

    canvas.addEventListener("wheel", (e) => {
      const zoomSpeed = 2;
      const forward = camera.getDirection(BABYLON.Axis.Z);

      if (e.deltaY < 0) {
        camera.position.addInPlace(forward.scale(zoomSpeed));
      } else {
        camera.position.addInPlace(forward.scale(-zoomSpeed));
      }
    });

    const MIN_Y = 1, MAX_Y = 400;
    scene.registerBeforeRender(()=>{
      if(camera.position.y<MIN_Y) camera.position.y=MIN_Y;
      if(camera.position.y>MAX_Y) camera.position.y=MAX_Y;
    });
  }
  
  if (camera.lowerRadiusLimit !== undefined) {
    camera.lowerRadiusLimit = 20;
    camera.upperRadiusLimit = 300;
    camera.lowerBetaLimit = 0.1;
    camera.upperBetaLimit = Math.PI/2.2;
  }
  
  camera.attachControl(canvas, true);
  cameraWasAttached = true;
  
  // Tratamento de contexto WebGL perdido
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    console.log("WebGL context lost - prevenindo crash");
    
    if (engine) {
      engine.stopRenderLoop();
    }
    
    NotificationSystem.show("Recarregando recursos 3D...", "warning", 5000);
  }, false);

  canvas.addEventListener('webglcontextrestored', () => {
    console.log("WebGL context restored");
    
    if (engine) {
      engine.initWebGL();
      engine.resize();
      engine.runRenderLoop(() => {
        if (scene) scene.render();
      });
    }
    
    NotificationSystem.show("Recursos 3D restaurados", "success");
  }, false);
  
  // Iluminação
  const hemiLight = new BABYLON.HemisphericLight("hemiLight", new BABYLON.Vector3(0, 1, 0), scene);
  hemiLight.intensity = 0.8;
  
  const dirLight = new BABYLON.DirectionalLight("dirLight", new BABYLON.Vector3(-1, -1, -1), scene);
  dirLight.intensity = 0.5;
  
  // Chão
  const ground = BABYLON.MeshBuilder.CreateGround("ground", { width: 20, height: 20 }, scene);
  ground.position.y = -0.05;
  ground.isPickable = true;
  
  const groundMat = new BABYLON.StandardMaterial("groundMat", scene);
  groundMat.diffuseColor = new BABYLON.Color3(0.1, 0.15, 0.2);
  groundMat.specularColor = new BABYLON.Color3(0.1, 0.1, 0.1);
  ground.material = groundMat;
  
// ===== CÉU AZUL LIMPO E REALISTA =====
const skyMaterial = new BABYLON.SkyMaterial("skyMaterial", scene);
skyMaterial.backFaceCulling = false;
skyMaterial.turbidity = 10;
skyMaterial.luminance = 1;
skyMaterial.useSunPosition = true;
skyMaterial.sunPosition = new BABYLON.Vector3(0, 100, 0);
skyMaterial.cameraOffset.y = 0;

const skybox = BABYLON.MeshBuilder.CreateBox("skyBox", { size: 2500.0 }, scene);
skybox.material = skyMaterial;

  
  // Carregamento do modelo
  BABYLON.SceneLoader.Append("https://linckrafael.github.io/Smamus3Dv7/", PARKING_MODEL_FILE, scene, () => {
    NotificationSystem.show("Modelo do estacionamento carregado", "success");
  });

  
  setupInteractions();
  setupKeyboardControls();
  if (!isMobile) setupScrollBlocking();
  
  // Iniciar Firebase sync
  iniciarFirebaseSync();
}




// ===== SISTEMA DE BLOQUEIO DE CÂMERA =====
function toggleCameraLock() {
  if (role === 'viewer') {
    NotificationSystem.show("Apenas operadores podem bloquear a câmera", "warning");
    return;
  }
  
  const lockBtn = document.getElementById('cameraLockBtn');
  const lockIcon = document.getElementById('lockIcon');
  const lockText = document.getElementById('lockText');
  
  if (isCameraLocked) {
    isCameraLocked = false;
    camera.attachControl(canvas, true);
    cameraWasAttached = true;
    
    lockBtn.className = 'unlocked';
    lockIcon.className = 'fas fa-unlock';
    lockText.textContent = 'Câmera Livre';
    
    NotificationSystem.show("Câmera desbloqueada - Navegação livre", "success");
  } else {
    isCameraLocked = true;
    
    savedCameraState = {
      position: camera.position.clone(),
      rotation: camera.rotation ? camera.rotation.clone() : null,
      target: camera.getTarget ? camera.getTarget() : null,
      alpha: camera.alpha,
      beta: camera.beta,
      radius: camera.radius
    };
    
    camera.detachControl(canvas);
    cameraWasAttached = false;
    
    lockBtn.className = 'locked';
    lockIcon.className = 'fas fa-lock';
    lockText.textContent = 'Câmera Fixa';
    
    NotificationSystem.show("Câmera bloqueada nesta posição", "warning");
  }
  
  updateNavigationHelp();
}

// ===== BLOQUEIO DE SCROLL PARA DESKTOP =====
function setupScrollBlocking() {
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    e.stopPropagation();

    if (isCameraLocked) {
      return false;
    }

    if (isEditingMode && isCtrlPressed && vagaSelecionada) {
      const delta = e.deltaY;
      const rotationStep = BABYLON.Tools.ToRadians(delta > 0 ? 3 : -3);
      vagaSelecionada.mesh.rotation.y += rotationStep;
      updateVagaElements();
      NotificationSystem.show("Vaga rotacionada", "info", 500);
      return false;
    }

    if (!camera) return false;

    const delta = e.deltaY;
    const arcZoomSpeed = 0.1;
    const universalZoomFactor = 0.1;

    if (camera.getClassName && camera.getClassName() === "ArcRotateCamera") {
      camera.radius += delta * arcZoomSpeed;

      if (camera.lowerRadiusLimit !== undefined) {
        if (camera.radius < camera.lowerRadiusLimit) camera.radius = camera.lowerRadiusLimit;
        if (camera.radius > camera.upperRadiusLimit) camera.radius = camera.upperRadiusLimit;
      }
    }
    else if (camera.getClassName && camera.getClassName() === "UniversalCamera") {
      let forward = camera.getDirection(BABYLON.Axis.Z);
      forward.normalize();
      camera.position.addInPlace(forward.scale(-delta * universalZoomFactor));

      const GROUND_Y = -0.05;
      const MIN_Y = GROUND_Y + 1;
      if (camera.position.y < MIN_Y) camera.position.y = MIN_Y;
    }

    return false;
  }, supportsPassive ? { passive: false, capture: true } : false);
}

// ===== CONTROLES DE TECLADO =====
function setupKeyboardControls() {
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey) {
      if (!isCtrlPressed) {
        isCtrlPressed = true;
        if (!isCameraLocked && camera.inputs) {
          camera.detachControl(canvas);
          cameraWasAttached = false;
          canvas.classList.add('camera-locked');
        }
        updateNavigationHelp();
      }
    }
    
    if (e.key === 'Escape' && isEditingMode) {
      cancelVagaEdit();
    }
    
    if (e.key === 'T' || e.key === 't') {
      setTopView();
    }
    if (e.key === 'Y' || e.key === 'y') {
     setIsometricView();
    }
    if (e.key === 'R' || e.key === 'r') {
      resetCamera();
    }
  });
  
  window.addEventListener('keyup', (e) => {
    if (!e.ctrlKey && !e.metaKey) {
      if (isCtrlPressed) {
        isCtrlPressed = false;
        if (!isDragging && !isCameraLocked && camera.inputs) {
          camera.attachControl(canvas, true);
          cameraWasAttached = true;
          canvas.classList.remove('camera-locked');
        }
        updateNavigationHelp();
      }
    }
  });
}

function resetCamera() {
  if (camera.getClassName() === "ArcRotateCamera") {
    camera.setTarget(new BABYLON.Vector3(-115, 10, -27));
    camera.alpha = BABYLON.Tools.ToRadians(158);
    camera.beta = BABYLON.Tools.ToRadians(55);
    camera.radius = 550;
  } else {
    camera.position = new BABYLON.Vector3(24, 80, -15);
    camera.rotation.x = Math.PI / 5;
    camera.rotation.y = 10.6;
  }
  NotificationSystem.show("Câmera resetada", "info", 2000);
}

function setTopView() {
  if (camera.getClassName() === "ArcRotateCamera") {
    camera.setTarget(new BABYLON.Vector3(-105, 0, -38));
    camera.alpha = 0;
    camera.beta = Math.PI / 10;
    camera.radius = 200;
  } else {
    camera.position = new BABYLON.Vector3(-95, 450, -40);
    camera.setTarget(new BABYLON.Vector3(-95, 0, -40));
  }
  NotificationSystem.show("Vista superior ativada", "info", 2000);
}

function setIsometricView() {
  if (camera.getClassName() === "ArcRotateCamera") {
    camera.setTarget(new BABYLON.Vector3(-25, 50, -23));
    camera.alpha = Math.PI / 15;  
    camera.beta = Math.PI / 3;
    camera.radius = 170;
  } else {
    camera.position = new BABYLON.Vector3(-220, 150, -100);
    camera.setTarget(new BABYLON.Vector3(-55, 20, -20));
    camera.rotation.x = Math.PI / 5;
    camera.rotation.y = 1;
  }
  NotificationSystem.show("Vista isométrica ativada", "info", 2000);
}

function focusOnSelected() {
  if (!vagaSelecionada) {
    NotificationSystem.show("Nenhuma vaga selecionada", "warning", 2000);
    return;
  }
  
  const target = vagaSelecionada.mesh.position.clone();
  
  if (camera.getClassName && camera.getClassName() === "ArcRotateCamera") {
    camera.setTarget(target);
    camera.radius = 40;
  } else {
    const distance = 20;
    const height = 15;
    const forward = camera.getDirection(BABYLON.Axis.Z);

    camera.position = new BABYLON.Vector3(
      target.x - forward.x * distance,
      target.y + height,
      target.z - forward.z * distance
    );

    camera.setTarget(target);
  }
  
  NotificationSystem.show(`Focado na ${vagaSelecionada.numero}`, "info", 2000);
}

// ===== SISTEMA DE FERRAMENTAS =====
function toggleTool(toolName) {
  if (isEditingMode && toolName !== 'edit') {
    cancelVagaEdit();
  }
  
  document.querySelectorAll('.tool-btn').forEach(btn => btn.classList.remove('active'));
  document.getElementById(toolName + 'Tool').classList.add('active');
  currentTool = toolName;
  
  if (toolName === 'create') {
    showCreationWizard();
  } else if (toolName === 'edit') {
    if (vagaSelecionada && (role === 'admin')) {
      startFreeEdit();
    } else {
      NotificationSystem.show("Selecione uma vaga primeiro", "warning");
    }
  }
  
  NotificationSystem.show(`Ferramenta ${toolName} ativada`, "info", 2000);
}

// ===== SISTEMA DE EDIÇÃO LIVRE =====
function startFreeEdit() {
  if (!vagaSelecionada || isEditingMode) return;
  
  isEditingMode = true;
  
  originalVagaState = {
    position: vagaSelecionada.mesh.position.clone(),
    rotation: vagaSelecionada.mesh.rotation.clone(),
    numero: vagaSelecionada.numero
  };
  
  if (vagaSelecionada.mesh.material) {
    vagaSelecionada.mesh.material.emissiveColor = new BABYLON.Color3(1, 0.6, 0);
  }
  
  document.getElementById('quickActions').classList.add('show');
  updateNavigationHelp();
  updateVagasList();
  
  NotificationSystem.show("Modo edição livre ativado! Use CTRL + Mouse para ajustar", "warning", 4000);
}

function saveVagaPosition() {
  if (!isEditingMode || !vagaSelecionada) return;
  
  if (vagaSelecionada.id) {
    atualizarFirebase(vagaSelecionada, vagaSelecionada.id);
  }
  
  exitEditMode();
  NotificationSystem.show(`Posição da ${vagaSelecionada.numero} salva!`, "success");
}

function cancelVagaEdit() {
  if (!isEditingMode || !vagaSelecionada || !originalVagaState) {
    exitEditMode();
    return;
  }
  
  vagaSelecionada.mesh.position.copyFrom(originalVagaState.position);
  vagaSelecionada.mesh.rotation.copyFrom(originalVagaState.rotation);
  vagaSelecionada.numero = originalVagaState.numero;
  
  updateVagaElements();
  
  exitEditMode();
  NotificationSystem.show("Alterações canceladas", "info");
}

function exitEditMode() {
  isEditingMode = false;
  originalVagaState = null;
  
  if (isDragging) {
    isDragging = false;
    canvas.style.cursor = 'default';
  }
  
  if (!isCtrlPressed && !cameraWasAttached && !isCameraLocked && camera.inputs) {
    camera.attachControl(canvas, true);
    cameraWasAttached = true;
    canvas.classList.remove('camera-locked');
  }
  
  if (vagaSelecionada && vagaSelecionada.mesh.material) {
    const color = vagaSelecionada.ocupada ? new BABYLON.Color3(0.8, 0.2, 0.2) : new BABYLON.Color3(0, 0.8, 0.3);
    vagaSelecionada.mesh.material.emissiveColor = new BABYLON.Color3(0.3, 0.6, 1);
  }
  
  document.getElementById('quickActions').classList.remove('show');
  updateNavigationHelp();
  updateVagasList();
}

function resetVagaRotation() {
  if (!isEditingMode || !vagaSelecionada) return;
  
  vagaSelecionada.mesh.rotation.y = 0;
  updateVagaElements();
  
  NotificationSystem.show("Rotação resetada", "info", 2000);
}

function updateVagaElements() {
  if (!vagaSelecionada) return;
  
  if (vagaSelecionada.carro) {
    vagaSelecionada.carro.rotation.y = vagaSelecionada.mesh.rotation.y;
    posicionarSobreVaga(vagaSelecionada.carro, vagaSelecionada.mesh);
  }
  
  if (vagaSelecionada.mesh._labelPlane) {
    vagaSelecionada.mesh._labelPlane.position = vagaSelecionada.mesh.position.clone().add(new BABYLON.Vector3(1.3, 0.2, 3));
  }
}

function updateNavigationHelp() {
  const help = document.getElementById('navigationHelp');
  
  if (isCameraLocked) {
    help.textContent = "🔒 Câmera bloqueada - Use o botão ao lado para liberar";
    help.classList.add('camera-locked');
    help.classList.remove('transform-mode', 'ctrl-active');
  } else if (isEditingMode && isCtrlPressed && vagaSelecionada) {
    help.textContent = "🎯 Modo Edição: CTRL + Arrastar = Mover | CTRL + Scroll = Girar | ESC = Cancelar";
    help.classList.add('transform-mode');
    help.classList.remove('ctrl-active', 'camera-locked');
  } else if (isEditingMode) {
    help.textContent = "✏️ Editando vaga: Segure CTRL + Mouse para ajustar posição e rotação";
    help.classList.add('transform-mode');
    help.classList.remove('ctrl-active', 'camera-locked');
  } else if (isCtrlPressed) {
    help.textContent = "🔒 CTRL ativo: Câmera pausada | Clique na vaga para editar";
    help.classList.add('ctrl-active');
    help.classList.remove('transform-mode', 'camera-locked');
  } else {
    help.innerHTML = '<i class="fas fa-info-circle"></i> <strong>Navegação:</strong> WASD = Mover | Mouse = Rotacionar | CTRL + Vaga = Editar | T = Topo | Y = Isométrica | R = Reset';
    help.classList.remove('transform-mode', 'ctrl-active', 'camera-locked');
  }
}

// ===== CRIAÇÃO DE VAGAS =====
function showCreationWizard() {
  document.getElementById('creationWizard').style.display = 'block';
}

function closeWizard() {
  document.getElementById('creationWizard').style.display = 'none';
  pendingPosition = null;
}

async function createVagasFromWizard() {
  if (role === 'viewer') {
    NotificationSystem.show("Sem permissão para criar vagas", "error");
    return;
  }
  
  const type = document.getElementById('creationType').value;
  const quantity = parseInt(document.getElementById('vagaQuantity').value);
  const spacing = parseFloat(document.getElementById('vagaSpacing').value);
  const orientation = parseFloat(document.getElementById('vagaOrientation').value);
  
  if (!pendingPosition) {
    NotificationSystem.show("Clique no mapa para definir a posição inicial", "warning");
    return;
  }
  
  const positions = calculatePositions(type, pendingPosition, quantity, spacing);
  
  for (let pos of positions) {
    await createVagaAt(pos, orientation);
  }
  
  NotificationSystem.show(`${quantity} vaga(s) criada(s) com sucesso!`, "success");
  closeWizard();
  updateUI();
}

function calculatePositions(type, startPos, quantity, spacing) {
  const positions = [];
  const spaceX = VAGA_LARGURA + spacing;
  const spaceZ = VAGA_COMPRIMENTO + spacing;
  
  switch (type) {
    case 'single':
      positions.push(startPos.clone());
      break;
      
    case 'row':
      for (let i = 0; i < quantity; i++) {
        positions.push(startPos.clone().add(new BABYLON.Vector3(i * spaceX, 0, 0)));
      }
      break;
      
    case 'column':
      for (let i = 0; i < quantity; i++) {
        positions.push(startPos.clone().add(new BABYLON.Vector3(0, 0, i * spaceZ)));
      }
      break;
      
    case 'grid':
      const cols = Math.ceil(Math.sqrt(quantity));
      const rows = Math.ceil(quantity / cols);
      for (let i = 0; i < quantity; i++) {
        const row = Math.floor(i / cols);
        const col = i % cols;
        positions.push(startPos.clone().add(new BABYLON.Vector3(col * spaceX, 0, row * spaceZ)));
      }
      break;
  }
  
  return positions;
}

async function createVagaAt(position, rotation = 0) {
  const mesh = criarVagaContorno(position);
  mesh.rotation.y = BABYLON.Tools.ToRadians(rotation);
  
  const ref = db.ref('vagas').push();
  const id = ref.key;
  const numero = `VAGA ${nextVagaNumber++}`;
  
  const vaga = {
    mesh,
    ocupada: false,
    carro: null,
    id,
    carModel: null,
    numero
  };
  
  vagas.push(vaga);
  
  await ref.set({
    x: position.x,
    y: position.y,
    z: position.z,
    rotY: mesh.rotation.y,
    ocupada: false,
    carModel: null,
    numero
  });
  
  adicionarNumeroNaVaga(vaga.mesh, numero.replace("VAGA ", ""));
  return vaga;
}

// ===== GERENCIAMENTO DE VAGAS =====
function criarVagaContorno(pos) {
  const plane = BABYLON.MeshBuilder.CreatePlane("vagaPlane", {
    width: VAGA_LARGURA,
    height: VAGA_COMPRIMENTO
  }, scene);
  
  plane.rotation.x = Math.PI / 2;
  plane.position = pos.clone().add(new BABYLON.Vector3(0, 0.01, 0));
  
  const mat = new BABYLON.StandardMaterial("vagaMat", scene);
  mat.diffuseColor = new BABYLON.Color3(0, 0.8, 0.3);
  mat.alpha = 0.6;
  mat.emissiveColor = new BABYLON.Color3(0, 0.2, 0.1);
  plane.material = mat;
  plane.isPickable = true;
  
  return plane;
}

function adicionarNumeroNaVaga(vagaMesh, numero) {
  if (vagaMesh._labelPlane) return;
  
  const plane = BABYLON.MeshBuilder.CreatePlane("vagaLabelPlane", { size: 2 }, scene);
  plane.position = vagaMesh.position.clone().add(new BABYLON.Vector3(1.3, 0.2, 3));
  plane.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
  plane.isPickable = false;
  
  const adt = BABYLON.GUI.AdvancedDynamicTexture.CreateForMesh(plane);
  const tb = new BABYLON.GUI.TextBlock();
  tb.text = numero;
  tb.color = "white";
  tb.fontSize = 500;
  tb.outlineWidth = 16;
  tb.outlineColor = "black";
  tb.fontWeight = "bold";
  adt.addControl(tb);
  
  vagaMesh._labelPlane = plane;
  vagaMesh._labelADT = adt;
  vagaMesh._labelTextBlock = tb;
}

function selectVaga(vaga) {
  if (isEditingMode && vagaSelecionada !== vaga) {
    exitEditMode();
  }
  
  if (vagaSelecionada && vagaSelecionada.mesh.material && !isEditingMode) {
    const color = vagaSelecionada.ocupada ? new BABYLON.Color3(0.8, 0.2, 0.2) : new BABYLON.Color3(0, 0.8, 0.3);
    vagaSelecionada.mesh.material.emissiveColor = color.scale(0.3);
  }
  
  vagaSelecionada = vaga;
  
  if (vaga && vaga.mesh.material && !isEditingMode) {
    vaga.mesh.material.emissiveColor = new BABYLON.Color3(0.3, 0.6, 1);
  }
  
  updateVagasList();
  NotificationSystem.show(`Vaga ${vaga.numero} selecionada`, "info", 2000);
  
  if (isCtrlPressed && (role === 'admin') && !isEditingMode) {
    currentTool = 'edit';
    document.querySelectorAll('.tool-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById('editTool').classList.add('active');
    startFreeEdit();
  }
}

function escolherCarroNormal() {
  carroCounter++;
  
  if (carroCounter % 150 === 0) {
    easterEggToggle = !easterEggToggle;
    return easterEggToggle ? "car11.glb" : "car8.glb";
  }
  
  return CAR_MODELS[Math.floor(Math.random() * CAR_MODELS.length)];
}

// ===== OPERAÇÕES DE VAGA =====
async function ocuparVaga() {
  if (role === "viewer" || !vagaSelecionada || vagaSelecionada.ocupada) return;
  
  vagaSelecionada.ocupada = true;
  vagaSelecionada.carModel = escolherCarroNormal();

  const _num = parseInt((vagaSelecionada.numero || '').replace('VAGA ', '')) || 0;
  if (_num === 14 || _num === 15) {
    vagaSelecionada.carModel = 'carpo.glb';
  }

  if (vagaSelecionada.mesh.material) {
    vagaSelecionada.mesh.material.diffuseColor = new BABYLON.Color3(0.8, 0.2, 0.2);
    if (!isEditingMode) {
      vagaSelecionada.mesh.material.emissiveColor = new BABYLON.Color3(0.8, 0.2, 0.2).scale(0.3);
    }
  }
  
  try {
    const carro = await carregarCarroNormalizado(vagaSelecionada, vagaSelecionada.carModel);
    vagaSelecionada.carro = carro;
    
    if (vagaSelecionada.id) {
      await atualizarFirebase(vagaSelecionada, vagaSelecionada.id);
    }
    
    NotificationSystem.show(`Vaga ${vagaSelecionada.numero} ocupada`, "success");
  } catch (e) {
    console.error("Erro ao carregar carro:", e);
    vagaSelecionada.ocupada = false;
    vagaSelecionada.carModel = null;
    NotificationSystem.show("Erro ao ocupar vaga", "error");
  }
  
  updateUI();
}

function liberarVaga() {
  if (role === "viewer" || !vagaSelecionada || !vagaSelecionada.ocupada) return;
  
  vagaSelecionada.ocupada = false;
  vagaSelecionada.carModel = null;
  
  if (vagaSelecionada.mesh.material) {
    vagaSelecionada.mesh.material.diffuseColor = new BABYLON.Color3(0, 0.8, 0.3);
    if (!isEditingMode) {
      vagaSelecionada.mesh.material.emissiveColor = new BABYLON.Color3(0, 0.2, 0.1);
    }
  }
  
  if (vagaSelecionada.carro) {
    vagaSelecionada.carro.dispose();
    vagaSelecionada.carro = null;
  }
  
  if (vagaSelecionada.id) {
    atualizarFirebase(vagaSelecionada, vagaSelecionada.id);
  }
  
  NotificationSystem.show(`Vaga ${vagaSelecionada.numero} liberada`, "success");
  updateUI();
}

function deleteVaga() {
  if (role !== "admin" || !vagaSelecionada) return;
  
  if (isEditingMode) exitEditMode();
  
  if (vagaSelecionada.carro) {
    vagaSelecionada.carro.dispose();
  }
  
  if (vagaSelecionada.mesh._labelPlane) {
    vagaSelecionada.mesh._labelPlane.dispose();
  }
  
  vagaSelecionada.mesh.dispose();
  
  if (vagaSelecionada.id) {
    db.ref('vagas/' + vagaSelecionada.id).remove();
  }
  
  vagas = vagas.filter(v => v !== vagaSelecionada);
  vagaSelecionada = null;
  
  NotificationSystem.show("Vaga excluída", "success");
  updateUI();
}

async function ocuparTodas() {
  if (role === "viewer") {
    NotificationSystem.show("Sem permissão para ocupar vagas", "error");
    return;
  }
  
  const livres = vagas.filter(v => !v.ocupada);
  
  if (livres.length === 0) {
    NotificationSystem.show("Não há vagas livres para ocupar", "warning");
    return;
  }
  
  if (!confirm(`Tem certeza que deseja ocupar todas as ${livres.length} vagas livres?`)) {
    return;
  }
  
  let sucessos = 0;
  
  for (let vaga of livres) {
    try {
      vaga.ocupada = true;
      vaga.carModel = escolherCarroNormal();


// Fixar carpo.glb nas vagas 14 e 15
const _num = parseInt((vaga.numero || '').replace('VAGA ', '')) || 0;
if (_num === 14 || _num === 15) {
  vaga.carModel = 'carpo.glb';
}


      
      if (vaga.mesh.material) {
        vaga.mesh.material.diffuseColor = new BABYLON.Color3(0.8, 0.2, 0.2);
        vaga.mesh.material.emissiveColor = new BABYLON.Color3(0.8, 0.2, 0.2).scale(0.3);
      }
      
      const carro = await carregarCarroNormalizado(vaga, vaga.carModel);
      vaga.carro = carro;
      
      if (vaga.id) {
        await atualizarFirebase(vaga, vaga.id);
      }
      
      sucessos++;
    } catch (e) {
      console.error("Erro ao ocupar vaga:", vaga.numero, e);
    }
  }
  
  NotificationSystem.show(`${sucessos} vagas ocupadas com sucesso!`, "success");
  updateUI();
}

async function liberarTodas() {
  if (role === "viewer") {
    NotificationSystem.show("Sem permissão para liberar vagas", "error");
    return;
  }
  
  const ocupadas = vagas.filter(v => v.ocupada);
  
  if (ocupadas.length === 0) {
    NotificationSystem.show("Não há vagas ocupadas para liberar", "warning");
    return;
  }
  
  if (!confirm(`Tem certeza que deseja liberar todas as ${ocupadas.length} vagas ocupadas?`)) {
    return;
  }
  
  for (let vaga of ocupadas) {
    vaga.ocupada = false;
    vaga.carModel = null;
    
    if (vaga.mesh.material) {
      vaga.mesh.material.diffuseColor = new BABYLON.Color3(0, 0.8, 0.3);
      vaga.mesh.material.emissiveColor = new BABYLON.Color3(0, 0.2, 0.1);
    }
    
    if (vaga.carro) {
      vaga.carro.dispose();
      vaga.carro = null;
    }
    
    if (vaga.id) {
      await atualizarFirebase(vaga, vaga.id);
    }
  }
  
  NotificationSystem.show(`${ocupadas.length} vagas liberadas`, "success");
  updateUI();
}

async function excluirTodas() {
  if (role !== "admin") {
    NotificationSystem.show("Apenas administradores podem excluir todas as vagas", "error");
    return;
  }
  
  if (vagas.length === 0) {
    NotificationSystem.show("Não há vagas para excluir", "warning");
    return;
  }
  
  const confirmText = `EXCLUIR TODAS as ${vagas.length} vagas`;
  const userInput = prompt(`⚠️ ATENÇÃO! Esta ação é IRREVERSÍVEL!\n\nDigite "${confirmText}" para confirmar:`);
  
  if (userInput !== confirmText) {
    NotificationSystem.show("Operação cancelada", "info");
    return;
  }
  
  const totalVagas = vagas.length;
  
  for (let vaga of vagas) {
    if (vaga.carro) {
      vaga.carro.dispose();
      vaga.carro = null;
    }
    
    if (vaga.mesh._labelPlane) {
      vaga.mesh._labelPlane.dispose();
    }
    
    vaga.mesh.dispose();
    
    if (vaga.id) {
      await db.ref('vagas/' + vaga.id).remove();
    }
  }
  
  vagas = [];
  vagaSelecionada = null;
  nextVagaNumber = 1;
  
  NotificationSystem.show(`${totalVagas} vagas excluídas permanentemente`, "success");
  updateUI();
}

function exportarDados() {
  const dados = vagas.map(v => ({
    numero: v.numero,
    ocupada: v.ocupada,
    x: v.mesh.position.x,
    y: v.mesh.position.y,
    z: v.mesh.position.z,
    rotacao: v.mesh.rotation.y
  }));
  
  const json = JSON.stringify(dados, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  
  const a = document.createElement('a');
  a.href = url;
  a.download = `estacionamento_${new Date().toISOString().split('T')[0]}.json`;
  a.click();
  
  URL.revokeObjectURL(url);
  NotificationSystem.show("Dados exportados", "success");
}

// ===== SISTEMA DE CARROS OTIMIZADO PARA iOS =====
function getSizeOf(node) {
  const bv = node.getHierarchyBoundingVectors(true);
  return { size: bv.max.subtract(bv.min), bv };
}

function normalizarOrientacao(carroRoot) {
  let { size } = getSizeOf(carroRoot);
  const minAxis = (size.x <= size.y && size.x <= size.z) ? 'x' : 
                  (size.y <= size.x && size.y <= size.z ? 'y' : 'z');
  
  if (minAxis === 'z') {
    carroRoot.rotate(BABYLON.Axis.X, -Math.PI / 2);
  } else if (minAxis === 'x') {
    carroRoot.rotate(BABYLON.Axis.Z, Math.PI / 2);
  }
  
  ({ size } = getSizeOf(carroRoot));
  if (size.x > size.z) {
    carroRoot.rotate(BABYLON.Axis.Y, -Math.PI / 2);
  }
}

function posicionarSobreVaga(carroRoot, vagaMesh) {
  const { bv } = getSizeOf(carroRoot);
  const minY = bv.min.y;
  
  carroRoot.position.x = vagaMesh.position.x;
  carroRoot.position.z = vagaMesh.position.z;
  carroRoot.position.y = vagaMesh.position.y - minY + 0.01;
}

function escalarParaVaga(carroRoot) {
  const oldRotY = carroRoot.rotation.y;
  carroRoot.rotation.y = 0;
  
  const { size } = getSizeOf(carroRoot);
  const sx = VAGA_LARGURA / size.x;
  const sy = VAGA_ALTURA / size.y;
  const sz = VAGA_COMPRIMENTO / size.z;
  const s = Math.min(sx, sy, sz) * MARGEM_ESCALA;
  
  carroRoot.scaling.set(s, s, s);
  carroRoot.rotation.y = oldRotY;
}

async function carregarCarroNormalizado(vaga, modelFile) {
  const file = modelFile || CAR_MODELS[Math.floor(Math.random() * CAR_MODELS.length)];
  
  try {
    // Adiciona timeout para iOS
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error('Timeout loading model')), 5000)
    );
    
    const loadPromise = BABYLON.SceneLoader.LoadAssetContainerAsync(
      CAR_BASE_URL, 
      file, 
      scene
    );
    
    const container = await Promise.race([loadPromise, timeoutPromise]);
    
    // Limpa texturas não utilizadas (importante para iOS)
    if (isIOS) {
      scene.cleanCachedTextureBuffer();
    }
    
    const carroRoot = new BABYLON.TransformNode("carroRoot", scene);
    
    // Otimização para iOS: simplifica materiais
    container.meshes.forEach(m => {
      if (m.parent == null) m.parent = carroRoot;
      
      // Reduz qualidade de texturas no iOS
      if (m.material && isIOS) {
        m.material.freeze(); // Congela material para economizar memória
      }
      
      scene.addMesh(m);
    });
    
    container.materials.forEach(mat => {
      if (isIOS) {
        mat.freeze(); // Congela materiais no iOS
      }
      scene.addMaterial(mat);
    });

    carroRoot.rotationQuaternion = null;
    normalizarOrientacao(carroRoot);
    escalarParaVaga(carroRoot);
    carroRoot.rotation.y = vaga.mesh.rotation.y;
    posicionarSobreVaga(carroRoot, vaga.mesh);
    
    return carroRoot;
    
  } catch (error) {
    console.error("Erro ao carregar modelo:", error);
    throw error;
  }
}

function canWrite() {
  return role === "admin" || role === "operator";
}

function atualizarFirebase(vaga, id) {
  if (!canWrite()) {
    NotificationSystem.show("Sem permissão para alterar dados", "error");
    return;
  }
  return db.ref('vagas/' + id).update({
    x: vaga.mesh.position.x,
    y: vaga.mesh.position.y,
    z: vaga.mesh.position.z,
    rotY: vaga.mesh.rotation.y,
    ocupada: vaga.ocupada,
    carModel: vaga.carModel || null,
    numero: vaga.numero
  });
}

// ===== INTERAÇÕES APRIMORADAS =====
function setupInteractions() {
  scene.onPointerObservable.add((pointerInfo) => {
    switch (pointerInfo.type) {
      case BABYLON.PointerEventTypes.POINTERPICK:
        const pickResult = pointerInfo.pickInfo;
        if (!pickResult.hit) return;

        const pickedMesh = pickResult.pickedMesh;
        const vaga = vagas.find(v => v.mesh === pickedMesh);

        if (vaga) {
          selectVaga(vaga);
        } else {
          if (vagaSelecionada) {
            const color = vagaSelecionada.ocupada
              ? new BABYLON.Color3(0.8, 0.2, 0.2)
              : new BABYLON.Color3(0, 0.8, 0.3);
            vagaSelecionada.mesh.material.emissiveColor = color.scale(0.3);

            vagaSelecionada = null;
            updateVagasList();
            NotificationSystem.show("Nenhuma vaga selecionada", "info", 1500);
          }
        }
        break;
        
      case BABYLON.PointerEventTypes.POINTERMOVE:
        if (isDragging && isEditingMode && vagaSelecionada && lastPointerPosition) {
          const deltaX = scene.pointerX - lastPointerPosition.x;
          const deltaY = scene.pointerY - lastPointerPosition.y;
          
          let forward, right;
          
          if (camera.getClassName && camera.getClassName() === "ArcRotateCamera") {
            const alpha = camera.alpha;
            forward = new BABYLON.Vector3(-Math.sin(alpha), 0, -Math.cos(alpha));
            right = new BABYLON.Vector3(Math.cos(alpha), 0, -Math.sin(alpha));
          } else {
            const rotation = camera.rotation.clone();
            forward = new BABYLON.Vector3(
              Math.sin(rotation.y),
              0,
              Math.cos(rotation.y)
            );
            right = new BABYLON.Vector3(
              Math.cos(rotation.y),
              0,
              -Math.sin(rotation.y)
            );
          }
          
          forward.normalize();
          right.normalize();
          
          const sensitivity = 0.012;
          
          const moveRight = right.scale(deltaX * sensitivity);
          const moveForward = forward.scale(-deltaY * sensitivity);
          
          const totalMovement = moveRight.add(moveForward);
          vagaSelecionada.mesh.position.addInPlace(totalMovement);
          
          updateVagaElements();
        }
        
        if (lastPointerPosition) {
          lastPointerPosition = { x: scene.pointerX, y: scene.pointerY };
        }
        break;
        
      case BABYLON.PointerEventTypes.POINTERUP:
        if (isDragging) {
          isDragging = false;
          canvas.style.cursor = 'default';
        }
        lastPointerPosition = null;
        break;
    }
  });
}

// ===== SISTEMA DE AUTENTICAÇÃO =====
const ROLE_CREDENTIALS = {
  viewer:  { email: "viewer@smamus3d.com" },
  operator:{ email: "operador@smamus3d.com", password: "op1234" },
  admin:   { email: "admin@smamus3d.com", password: "smamusAdmin" }
};

function login() {
  const selectedRole = document.getElementById("roleSelect").value || "viewer";
  const userPassInput = document.getElementById("userPass");
  const enteredPassword = userPassInput.value;

  const creds = ROLE_CREDENTIALS[selectedRole];

  if (!creds || !creds.email) {
    NotificationSystem.show("Credenciais de role não configuradas ou-mail ausente.", "error");
    return;
  }
  
  if (selectedRole !== "viewer" && (!creds.password || enteredPassword !== creds.password)) {
      NotificationSystem.show("Senha incorreta ou ausente. Tente novamente.", "error");
      userPassInput.value = "";
      return;
  }
  
  if (selectedRole === "viewer") {
      role = selectedRole;
      NotificationSystem.show(`Logado como ${role}`, "success");
      updateUIAfterLogin && updateUIAfterLogin(role);
      const logoutBtn = document.getElementById("logoutBtn");
      if (logoutBtn) logoutBtn.classList.remove("hidden");
      return;
  }

  firebase.auth().signInWithEmailAndPassword(creds.email, creds.password)
    .then(async (userCredential) => {
      const user = userCredential.user;
      const uid = user.uid;

      const snap = await db.ref("roles/" + uid).once("value");
      const actualRole = snap.val();

      if (!actualRole) {
        NotificationSystem.show("Conta sem papel definido no banco (roles). Contate o admin.", "error");
        await firebase.auth().signOut();
        return;
      }

      if (actualRole !== selectedRole) {
        NotificationSystem.show(`Papel no banco (${actualRole}) difere do papel selecionado (${selectedRole}). Login cancelado.`, "error");
        await firebase.auth().signOut();
        return;
      }

      role = actualRole;
      document.getElementById("roleBadge").textContent =
        role === "admin" ? "Administrador" : role === "operator" ? "Operador" : "Usuário";

      NotificationSystem.show(`Logado como ${role}`, "success");
      updateUIAfterLogin && updateUIAfterLogin(role);
      const logoutBtn = document.getElementById("logoutBtn");
      if (logoutBtn) logoutBtn.classList.remove("hidden");

    })
    .catch((error) => {
      NotificationSystem.show("Falha no login do Firebase: " + error.message, "error");
      userPassInput.value = "";
    });
}

function updateUIAfterLogin(role) {
  const controlPanel = document.getElementById("controlPanel");
  const vagaActions = document.getElementById("vagaActions");
  const batchActions = document.getElementById("batchActions");
  const createTool = document.getElementById("createTool");
  const editTool = document.getElementById("editTool");
  const deleteButtons = document.querySelectorAll(".danger-btn");
  const roleBadge = document.getElementById("roleBadge");

  const logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn) logoutBtn.classList.remove("hidden");

  const roleSelect = document.getElementById("roleSelect");
  if (roleSelect) roleSelect.disabled = true;

  if (roleBadge) {
    roleBadge.textContent =
      role === "admin"
        ? "Administrador"
        : role === "operator"
        ? "Operador"
        : "Usuário";
    roleBadge.className =
      "role-badge " +
      (role === "admin"
        ? "role-admin"
        : role === "operator"
        ? "role-operator"
        : "role-viewer");
  }

  if (role === "viewer") {
    if (controlPanel) controlPanel.style.display = "block";
    if (vagaActions) vagaActions.style.display = "none";
    if (batchActions) batchActions.style.display = "none";
    if (createTool) createTool.style.display = "none";
    if (editTool) editTool.style.display = "none";
    deleteButtons.forEach(btn => (btn.style.display = "none"));
  }
  else if (role === "operator") {
    if (controlPanel) controlPanel.style.display = "block";
    if (vagaActions) vagaActions.style.display = "block";
    if (batchActions) batchActions.style.display = "block";
    if (createTool) createTool.style.display = "none";
    if (editTool) editTool.style.display = "none";
    deleteButtons.forEach(btn => (btn.style.display = "block"));
  }
  else if (role === "admin") {
    if (controlPanel) controlPanel.style.display = "block";
    if (vagaActions) vagaActions.style.display = "block";
    if (batchActions) batchActions.style.display = "block";
    if (createTool) createTool.style.display = "block";
    if (editTool) editTool.style.display = "block";
    deleteButtons.forEach(btn => (btn.style.display = "block"));
  }

  console.log(`Interface ajustada para role: ${role}`);
}

function logout() {
  firebase.auth().signOut().then(() => {
    role = "viewer";
    document.getElementById("roleBadge").textContent = "Usuário";
    document.getElementById("roleBadge").className = "role-badge role-viewer";
    NotificationSystem.show("Logout realizado com sucesso", "info");

    document.getElementById("logoutBtn").classList.add("hidden");
    document.getElementById("userPass").value = "";

    updateUIAfterLogin("viewer");

    const roleSelect = document.getElementById("roleSelect");
    if (roleSelect) roleSelect.disabled = false;
  }).catch((error) => {
    NotificationSystem.show("Erro ao fazer logout: " + error.message, "error");
  });
}

// ===== INTERFACE DE USUÁRIO =====
function updateUI() {
  updateMetrics();
  updateVagasList();
  updatePermissions();
}

function updateMetrics() {
  const total = vagas.length;
  const ocupadas = vagas.filter(v => v.ocupada).length;
  const livres = total - ocupadas;
  
  document.getElementById('totalVagas').textContent = total;
  document.getElementById('vagasLivres').textContent = livres;
  document.getElementById('vagasOcupadas').textContent = ocupadas;
}

function updatePermissions() {
  const roleBadge = document.getElementById('roleBadge');
  const roleNames = { viewer: 'Usuário', operator: 'Operador', admin: 'Administrador' };
  
  roleBadge.textContent = roleNames[role];
  roleBadge.className = `role-badge role-${role}`;
  
  const vagaActions = document.getElementById('vagaActions');
  const batchActions = document.getElementById('batchActions');
  const cameraLockBtn = document.getElementById('cameraLockBtn');
  
  if (role === 'viewer') {
    vagaActions.style.display = 'none';
    batchActions.style.display = 'none';
    cameraLockBtn.style.display = 'none';
  } else {
    vagaActions.style.display = 'block';
    batchActions.style.display = 'block';
    cameraLockBtn.style.display = 'block';
  }

  ['createTool', 'editTool', 'gridTool'].forEach(toolId => {
    const tool = document.getElementById(toolId);
    if (toolId === 'editTool') {
      tool.style.display = role !== 'viewer' && role !== 'operator' ? 'block' : 'none';
    } else {
      tool.style.display = role === 'admin' ? 'block' : 'none';
    }
  });
}

function updateVagasList() {
  const container = document.getElementById('vagasList');
  const searchTerm = document.getElementById('vagaSearch').value.toLowerCase();
  const activeFilter = document.querySelector('.filter-chip.active').dataset.filter;
  
  let filteredVagas = vagas.filter(vaga => {
    const matchesSearch = vaga.numero.toLowerCase().includes(searchTerm);
    const matchesFilter = activeFilter === 'all' || 
                         (activeFilter === 'livre' && !vaga.ocupada) ||
                         (activeFilter === 'ocupada' && vaga.ocupada);
    return matchesSearch && matchesFilter;
  });
  
  filteredVagas.sort((a, b) => {
    const numA = parseInt(a.numero.replace('VAGA ', '')) || 0;
    const numB = parseInt(b.numero.replace('VAGA ', '')) || 0;
    return numA - numB;
  });
  
  container.innerHTML = '';

  filteredVagas.forEach(vaga => {
    const isEditing = isEditingMode && vaga === vagaSelecionada;
    const item = document.createElement('div');
    item.className = `vaga-item ${vaga.ocupada ? 'ocupada' : 'livre'} ${vaga === vagaSelecionada ? (isEditing ? 'editing' : 'selected') : ''}`;
    
    const statusText = isEditing ? 'Editando' : (vaga.ocupada ? 'Ocupada' : 'Livre');
    const statusClass = isEditing ? 'status-editing' : (vaga.ocupada ? 'status-ocupada' : 'status-livre');
    
    item.innerHTML = `
      <div class="vaga-header">
        <div class="vaga-numero">${vaga.numero}</div>
        <div class="vaga-status ${statusClass}">
          ${statusText}
        </div>
      </div>

      <div class="vaga-actions">
        <button class="mini-btn" onclick="selectVaga(vagas.find(v => v.id === '${vaga.id}')); focusOnSelected();">
          <i class="fas fa-eye"></i> Ver
        </button>

        ${role !== 'viewer' && !isEditing ? `
          <button class="mini-btn" onclick="toggleVagaStatus('${vaga.id}')">
            <i class="fas fa-${vaga.ocupada ? 'car-side' : 'car'}"></i>
            ${vaga.ocupada ? 'Liberar' : 'Ocupar'}
          </button>
          ${role === 'admin' ? `
            <button class="mini-btn" onclick="selectVagaAndEdit('${vaga.id}')">
              <i class="fas fa-edit"></i> Editar
            </button>
          ` : ''}
        ` : ''}
      </div>
    `;

    item.addEventListener('click', () => selectVaga(vaga));
    container.appendChild(item);
  });
}

function selectVagaAndEdit(vagaId) {
  const vaga = vagas.find(v => v.id === vagaId);
  if (vaga) {
    selectVaga(vaga);
    toggleTool('edit');
  }
}

async function toggleVagaStatus(vagaId) {
  const vaga = vagas.find(v => v.id === vagaId);
  if (!vaga) return;
  
  selectVaga(vaga);
  
  if (vaga.ocupada) {
    liberarVaga();
  } else {
    await ocuparVaga();
  }
}

// ===== FIREBASE SYNC COM CLEANUP =====
function iniciarFirebaseSync() {
  // Remove listener anterior se existir
  if (vagasListener) {
    db.ref('vagas').off('value', vagasListener);
  }
  
  vagasListener = async (snapshot) => {
    const data = snapshot.val();
    
    if (!data) {
      // Limpa vagas existentes com dispose adequado
      for (let v of vagas) {
        if (v.carro) {
          v.carro.dispose();
          v.carro = null;
        }
        if (v.mesh) {
          if (v.mesh._labelPlane) v.mesh._labelPlane.dispose();
          v.mesh.dispose();
        }
      }
      vagas = [];
      nextVagaNumber = 1;
      updateUI();
      return;
    }
    
    let maxNum = 0;
    Object.keys(data).forEach(id => {
      const num = parseInt(data[id].numero?.replace('VAGA ', '')) || 0;
      if (num > maxNum) maxNum = num;
    });
    nextVagaNumber = maxNum + 1;
    
    Object.keys(data).forEach(async (id) => {
      const vData = data[id];
      let vaga = vagas.find(v => v.id === id);
      
      if (!vaga) {
        const mesh = criarVagaContorno(new BABYLON.Vector3(vData.x, vData.y, vData.z));
        mesh.rotation.y = vData.rotY || 0;
        
        if (vData.ocupada && mesh.material) {
          mesh.material.diffuseColor = new BABYLON.Color3(0.8, 0.2, 0.2);
          mesh.material.emissiveColor = new BABYLON.Color3(0.8, 0.2, 0.2).scale(0.3);
        }
        
        const numero = vData.numero || `VAGA ${nextVagaNumber++}`;
        vaga = {
          mesh,
          ocupada: vData.ocupada,
          carro: null,
          id,
          carModel: vData.carModel || null,
          numero
        };

        const _numCriada = parseInt((numero || '').replace('VAGA ', '')) || 0;
        if ((_numCriada === 14 || _numCriada === 15) && vaga.ocupada) {
          vaga.carModel = 'carpo.glb';
        }
        
        vagas.push(vaga);
        
        if (!vData.numero) {
          db.ref('vagas/' + id + '/numero').set(numero);
        }
        
        adicionarNumeroNaVaga(mesh, numero.replace("VAGA ", ""));
        
        if (vaga.ocupada && !vaga.carro) {
          // Delay escalonado para iOS
          if (isIOS) {
            setTimeout(async () => {
              try {
                const carro = await carregarCarroNormalizado(vaga, vaga.carModel);
                vaga.carro = carro;
              } catch (e) {
                console.error("Erro ao carregar carro:", e);
              }
            }, Math.random() * 2000);
          } else {
            try {
              const carro = await carregarCarroNormalizado(vaga, vaga.carModel);
              vaga.carro = carro;
            } catch (e) {
              console.error("Erro ao carregar carro:", e);
            }
          }
        }
      } else {
        vaga.mesh.position.x = vData.x;
        vaga.mesh.position.y = vData.y;
        vaga.mesh.position.z = vData.z;
        vaga.mesh.rotation.y = vData.rotY || 0;
        
        const wasOccupied = vaga.ocupada;
        vaga.ocupada = vData.ocupada;
        vaga.carModel = vData.carModel || null;
        vaga.numero = vData.numero || vaga.numero || null;
        
        const _numAtual = parseInt((vaga.numero || '').replace('VAGA ', '')) || 0;
        if ((_numAtual === 14 || _numAtual === 15) && vaga.ocupada) {
          vaga.carModel = 'carpo.glb';
        }
        
        if (!isEditingMode || vaga !== vagaSelecionada) {
          if (vaga.ocupada && vaga.mesh.material) {
            vaga.mesh.material.diffuseColor = new BABYLON.Color3(0.8, 0.2, 0.2);
            vaga.mesh.material.emissiveColor = new BABYLON.Color3(0.8, 0.2, 0.2).scale(0.3);
          } else if (vaga.mesh.material) {
            vaga.mesh.material.diffuseColor = new BABYLON.Color3(0, 0.8, 0.3);
            vaga.mesh.material.emissiveColor = new BABYLON.Color3(0, 0.2, 0.1);
          }
        }
        
        if (vaga.ocupada && !vaga.carro) {
          if (isIOS) {
            setTimeout(async () => {
              try {
                const carro = await carregarCarroNormalizado(vaga, vaga.carModel);
                vaga.carro = carro;
              } catch (e) {
                console.error("Erro ao carregar carro:", e);
              }
            }, Math.random() * 2000);
          } else {
            try {
              const carro = await carregarCarroNormalizado(vaga, vaga.carModel);
              vaga.carro = carro;
            } catch (e) {
              console.error("Erro ao carregar carro:", e);
            }
          }
        } else if (!vaga.ocupada && vaga.carro) {
          vaga.carro.dispose();
          vaga.carro = null;
        }
        
        if (vaga.mesh._labelTextBlock) {
          vaga.mesh._labelTextBlock.text = vaga.numero.replace("VAGA ", "");
        }
        
        if (!vData.numero && vaga.numero) {
          db.ref('vagas/' + id + '/numero').set(vaga.numero);
        }
      }
    });
    
    updateUI();
  };
  
  db.ref('vagas').on('value', vagasListener);
}

// ===== LIMPEZA COMPLETA PARA iOS =====
window.addEventListener('beforeunload', () => {
  console.log("Limpando recursos antes de sair...");
  
  // Para todos os observers do Firebase
  if (vagasListener) {
    db.ref('vagas').off('value', vagasListener);
  }
  
  // Limpa todos os carros e vagas
  vagas.forEach(vaga => {
    if (vaga.carro) {
      vaga.carro.dispose();
    }
    if (vaga.mesh) {
      if (vaga.mesh._labelPlane) {
        vaga.mesh._labelPlane.dispose();
      }
      if (vaga.mesh._labelADT) {
        vaga.mesh._labelADT.dispose();
      }
      vaga.mesh.dispose();
    }
  });
  
  // Limpa a cena completamente
  if (scene) {
    scene.dispose();
  }
  
  // Para e limpa a engine
  if (engine) {
    engine.stopRenderLoop();
    engine.dispose();
  }
  
  // Limpa arrays
  vagas = [];
  vagaSelecionada = null;
  
  // Remove todos os event listeners
  canvas.removeEventListener('wheel', null);
  window.removeEventListener('keydown', null);
  window.removeEventListener('keyup', null);
});

// iOS específico: força limpeza de contexto WebGL
window.addEventListener('pagehide', () => {
  if (engine && engine._gl) {
    const gl = engine._gl;
    const loseContext = gl.getExtension('WEBGL_lose_context');
    if (loseContext) {
      loseContext.loseContext();
    }
  }
});

// ===== MONITORAMENTO DE MEMÓRIA =====
if ('performance' in window && 'memory' in performance) {
  setInterval(() => {
    const memInfo = performance.memory;
    const usagePercent = memInfo.usedJSHeapSize / memInfo.jsHeapSizeLimit;
    
    if (usagePercent > 0.9) {
      console.warn("Memória alta detectada, limpando cache...");
      scene.cleanCachedTextureBuffer();
      
      // Remove carros das vagas mais distantes da câmera
      if (camera && vagas.length > 10) {
        const cameraPos = camera.position;
        vagas
          .filter(v => v.carro)
          .sort((a, b) => {
            const distA = BABYLON.Vector3.Distance(a.mesh.position, cameraPos);
            const distB = BABYLON.Vector3.Distance(b.mesh.position, cameraPos);
            return distB - distA;
          })
          .slice(0, 3)
          .forEach(v => {
            if (v.carro) {
              v.carro.setEnabled(false);
            }
          });
      }
    }
  }, 5000);
}

// ===== INICIALIZAÇÃO =====
if (isIOS && isReload) {
  console.log("Reload detectado no iOS - aplicando otimizações");
  
  // Força limpeza do cache de texturas
  if (typeof BABYLON !== 'undefined' && BABYLON.Engine) {
    BABYLON.Engine.audioEngine = null;
  }
  
  // Pequeno delay antes de inicializar para dar tempo do Safari limpar recursos
  setTimeout(() => {
    initializeScene();
    engine.runRenderLoop(() => scene.render());
  }, 100);
} else {
  // Inicialização normal
  initializeScene();
  engine.runRenderLoop(() => scene.render());
}

window.addEventListener("resize", () => {
  engine.resize();
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ===== EVENT LISTENERS =====
document.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => {
    NotificationSystem.show("Sistema 3D otimizado para iOS - Performance melhorada", "info", 5000);
  }, 2000);

  document.querySelectorAll('.filter-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      updateVagasList();
    });
  });
  
  document.getElementById('vagaSearch').addEventListener('input', updateVagasList);
  
  if (window.innerWidth <= 1024) {
    ['controlPanel', 'vagasPanel'].forEach(panelId => {
      const panel = document.getElementById(panelId);
      const handle = panel.querySelector('.mobile-handle');
      
      if (handle) {
        handle.addEventListener('click', () => {
          panel.classList.toggle('expanded');
        });
      }
    });
  }
  
  document.getElementById('creationType').addEventListener('change', (e) => {
    const isSingle = e.target.value === 'single';
    document.getElementById('quantityGroup').style.display = isSingle ? 'none' : 'block';
    document.getElementById('spacingGroup').style.display = isSingle ? 'none' : 'block';
  });
  
  // Hamburger menu
  const hamburgerBtn = document.getElementById("hamburgerBtn");
  const controlPanel = document.getElementById("controlPanel");

  if (hamburgerBtn && controlPanel) {
    hamburgerBtn.addEventListener("click", (e) => {
      if (controlPanel.classList.contains("mobile-open")) {
        controlPanel.classList.add("hiding");
        setTimeout(()=> {
          controlPanel.classList.remove("mobile-open", "showing", "hiding");
        }, 180);
      } else {
        controlPanel.classList.add("mobile-open");
        void controlPanel.offsetWidth;
        controlPanel.classList.add("showing");
      }
    });

    document.addEventListener("click", (ev) => {
      if (!controlPanel.classList.contains("mobile-open")) return;
      const target = ev.target;
      if (target === hamburgerBtn || controlPanel.contains(target)) return;
      controlPanel.classList.add("hiding");
      setTimeout(()=> {
        controlPanel.classList.remove("mobile-open", "showing", "hiding");
      }, 180);
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && controlPanel.classList.contains("mobile-open")) {
        controlPanel.classList.add("hiding");
        setTimeout(()=> {
          controlPanel.classList.remove("mobile-open", "showing", "hiding");
        }, 120);
      }
    });
  }
  
  // Relógio
  function atualizarRelogio() {
    const agora = new Date();
    const horas = String(agora.getHours()).padStart(2, '0');
    const minutos = String(agora.getMinutes()).padStart(2, '0');
    const segundos = String(agora.getSeconds()).padStart(2, '0');
    const dia = String(agora.getDate()).padStart(2, '0');
    const mes = String(agora.getMonth() + 1).padStart(2, '0');
    const ano = agora.getFullYear();

    document.getElementById("horaAtual").textContent = `${horas}:${minutos}:${segundos}`;
    document.getElementById("dataAtual").textContent = `${dia}/${mes}/${ano}`;
  }

  setInterval(atualizarRelogio, 1000);
  atualizarRelogio();
  
  // Enter key login
  const userPassInput = document.getElementById("userPass");
  userPassInput.addEventListener("keydown", function(event) {
    if (event.key === "Enter") {
      login();
    }
  });
});

// ===== EXPOSIÇÃO DE FUNÇÕES GLOBAIS =====
window.login = login;
window.logout = logout;
window.toggleTool = toggleTool;
window.showCreationWizard = showCreationWizard;
window.closeWizard = closeWizard;
window.createVagasFromWizard = createVagasFromWizard;
window.startFreeEdit = startFreeEdit;
window.saveVagaPosition = saveVagaPosition;
window.cancelVagaEdit = cancelVagaEdit;
window.resetVagaRotation = resetVagaRotation;
window.ocuparVaga = ocuparVaga;
window.liberarVaga = liberarVaga;
window.deleteVaga = deleteVaga;
window.ocuparTodas = ocuparTodas;
window.liberarTodas = liberarTodas;
window.excluirTodas = excluirTodas;
window.exportarDados = exportarDados;
window.toggleVagaStatus = toggleVagaStatus;
window.selectVaga = selectVaga;
window.selectVagaAndEdit = selectVagaAndEdit;
window.resetCamera = resetCamera;
window.focusOnSelected = focusOnSelected;
window.setTopView = setTopView;
window.setIsometricView = setIsometricView;
window.toggleCameraLock = toggleCameraLock;

</script>