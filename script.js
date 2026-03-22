/* DOM Elements */
const videoElement = document.getElementById('input_video');
const canvasElement = document.getElementById('output_canvas');
const canvasCtx = canvasElement.getContext('2d');
const statusIndicator = document.getElementById('status-indicator');
const statusText = statusIndicator.querySelector('.status-text');
const currentTextEl = document.getElementById('current-text');
const historyList = document.getElementById('history-list');

/* State */
let lastDetectedSign = null;
let signHoldFrames = 0;
let historyQueue = [];
const FRAMES_TO_CONFIRM = 10; // Approx 300ms at 30fps

/* Setup Audio */
const synth = window.speechSynthesis;

/* Simple Heuristic to detect signs */
function detectGesture(landmarks) {
    // Check if fingers are extended using Y coordinate comparison
    // MediaPipe Y: 0 is top, 1 is bottom
    const isIndexOpen = landmarks[8].y < landmarks[6].y;
    const isMiddleOpen = landmarks[12].y < landmarks[10].y;
    const isRingOpen = landmarks[16].y < landmarks[14].y;
    const isPinkyOpen = landmarks[20].y < landmarks[18].y;

    // Thumb logic
    // We check if thumb tip (4) is higher than thumb IP (3) and MCP (2) 
    const isThumbUp = landmarks[4].y < landmarks[3].y && landmarks[4].y < landmarks[5].y && landmarks[4].y < landmarks[9].y;
    
    // Simplistic Logic Tree based on combinations mapping to defined subset
    if (isIndexOpen && isMiddleOpen && isRingOpen && isPinkyOpen) {
        return "Hello"; // All 4 fingers up
    }
    else if (isIndexOpen && isMiddleOpen && isRingOpen && !isPinkyOpen) {
        return "Water"; // Index, Middle, Ring up (ASL for W/Water)
    }
    else if (!isIndexOpen && isMiddleOpen && isRingOpen && isPinkyOpen) {
        return "Perfect"; // Index closed, others up (OK sign)
    }
    else if (isIndexOpen && isMiddleOpen && !isRingOpen && !isPinkyOpen) {
        return "Thank You"; // Peace pattern mapped to Thank you
    }
    else if (isIndexOpen && !isMiddleOpen && !isRingOpen && isPinkyOpen) {
        return "I Love You"; // Index and Pinky up (Rock on / ILoveYou in ASL)
    }
    else if (isIndexOpen && !isMiddleOpen && !isRingOpen && !isPinkyOpen) {
        return "No"; // Only Index up
    }
    else if (!isIndexOpen && isMiddleOpen && !isRingOpen && !isPinkyOpen) {
        return "Fuck You"; // Only Middle up
    }
    else if (!isIndexOpen && !isMiddleOpen && !isRingOpen && isPinkyOpen) {
        return "Call Me"; // Only Pinky up (Shaka/Call me)
    }
    else if (!isIndexOpen && !isMiddleOpen && !isRingOpen && !isPinkyOpen) {
        if (isThumbUp) {
            return "Yes"; // Thumb up, others closed
        } 
        else {
            return "Help"; // Fist
        }
    }
    
    return null;
}

function updateStatus(status) {
    statusIndicator.className = 'status-indicator ' + status.toLowerCase();
    if (status === 'Loading') statusText.innerText = 'Loading Model...';
    if (status === 'NoHand') statusText.innerText = 'No Hand Detected';
    if (status === 'Detecting') statusText.innerText = 'Detecting...';
}

function onResults(results) {
    canvasCtx.save();
    canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);
    
    // Draw the image
    canvasCtx.drawImage(results.image, 0, 0, canvasElement.width, canvasElement.height);

    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        updateStatus('Detecting');
        
        for (const landmarks of results.multiHandLandmarks) {
            // Draw skeleton
            drawConnectors(canvasCtx, landmarks, HAND_CONNECTIONS, {color: '#8b5cf6', lineWidth: 4});
            drawLandmarks(canvasCtx, landmarks, {color: '#10b981', lineWidth: 2, radius: 5});
            
            const detectedStr = detectGesture(landmarks);
            
            if (detectedStr) {
                if (detectedStr === lastDetectedSign) {
                    signHoldFrames++;
                    if (signHoldFrames === FRAMES_TO_CONFIRM) {
                        handleConfirmedSign(detectedStr);
                    }
                } else {
                    lastDetectedSign = detectedStr;
                    signHoldFrames = 1;
                }
            } else {
                lastDetectedSign = null;
                signHoldFrames = 0;
            }
            
            // Process only the first detected hand
            break;
        }
    } else {
        updateStatus('NoHand');
        lastDetectedSign = null;
        signHoldFrames = 0;
    }
    canvasCtx.restore();
}

let speechTimeout = null;

function handleConfirmedSign(signString) {
    // Only process if different from most recent history entry 
    // to avoid repetitively outputting the same continuously held sign
    if (historyQueue.length > 0 && historyQueue[0].text === signString) {
        // If holding same sign but passed some time could re-trigger, 
        // but simple mapping: strict debounce until hand moves.
        return; 
    }

    // 1. Update UI Text
    currentTextEl.innerText = signString;
    currentTextEl.classList.remove('placeholder');
    currentTextEl.style.color = '#10b981';
    currentTextEl.style.transform = 'scale(1.1)';
    
    setTimeout(() => {
        currentTextEl.style.transform = 'scale(1)';
        currentTextEl.style.color = 'var(--text-primary)';
    }, 300);

    // 2. Speak Text
    // Cancel any currently speaking text to ensure snappy response
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(signString);
    utterance.rate = 1.1; // Slightly faster for responsive feel
    synth.speak(utterance);

    // 3. Update History
    historyQueue.unshift({
        text: signString,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    });
    
    if (historyQueue.length > 5) {
        historyQueue.pop();
    }

    renderHistory();
}

function renderHistory() {
    historyList.innerHTML = '';
    
    historyQueue.forEach(item => {
        const li = document.createElement('li');
        
        const textSpan = document.createElement('span');
        textSpan.innerText = getEmojiForSign(item.text) + " " + item.text;
        textSpan.style.fontWeight = "600";
        
        const timeSpan = document.createElement('span');
        timeSpan.className = 'time-stamp';
        timeSpan.innerText = item.time;
        
        li.appendChild(textSpan);
        li.appendChild(timeSpan);
        historyList.appendChild(li);
    });
}

function getEmojiForSign(sign) {
    switch (sign) {
        case "Hello": return "🖐";
        case "Help": return "✊";
        case "Yes": return "👍";
        case "No": return "☝";
        case "Thank You": return "✌";
        case "Water": return "💧";
        case "Perfect": return "👌";
        case "I Love You": return "🤟";
        case "Call Me": return "🤙";
        case "Fuck You": return "🖕";
        default: return "✨";
    }
}

// MediaPipe Setup
const hands = new Hands({locateFile: (file) => {
  return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
}});

hands.setOptions({
  maxNumHands: 1,
  modelComplexity: 1,
  minDetectionConfidence: 0.7,
  minTrackingConfidence: 0.7
});

hands.onResults(onResults);

// Camera Setup
const camera = new Camera(videoElement, {
  onFrame: async () => {
    // Synchronize canvas size to video size
    if (videoElement.videoWidth && videoElement.videoHeight) {
        canvasElement.width = videoElement.videoWidth;
        canvasElement.height = videoElement.videoHeight;
    }
    await hands.send({image: videoElement});
  },
  width: 640,
  height: 480
});

// Initialize Camera
updateStatus('Loading');
camera.start()
  .then(() => {
      console.log('Camera started');
  })
  .catch((err) => {
      console.error('Error starting camera', err);
      statusText.innerText = "Camera access denied or failed";
      statusIndicator.className = 'status-indicator nohand';
  });

// --- Speech Recognition for Teacher Subtitles ---
const subtitleText = document.getElementById('subtitle-text');
const subtitlesOverlay = document.querySelector('.subtitles-overlay');
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

if (SpeechRecognition) {
    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onresult = function(event) {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
            transcript += event.results[i][0].transcript;
        }
        
        if (transcript.trim() !== '') {
            subtitleText.innerText = transcript;
            subtitlesOverlay.classList.add('active');
        }
    };

    recognition.onerror = function(event) {
        if (event.error === 'not-allowed') {
            subtitleText.innerText = "Microphone access blocked.";
        }
    };

    recognition.onend = function() {
        // Automatically restart speech recognition when it stops
        try {
            recognition.start();
        } catch(e) {}
    };

    // Start recognition
    recognition.start();
} else {
    subtitleText.innerText = "Subtitles not supported in this browser (Use Chrome/Edge).";
}
