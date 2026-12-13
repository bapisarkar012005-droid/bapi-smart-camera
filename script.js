
const video = document.getElementById("camera");
const placeholder = document.getElementById("placeholder");
const cameraStatus = document.getElementById("cameraStatus");

const faceStatus = document.getElementById("faceStatus");
const eyeStatus = document.getElementById("eyeStatus");
const phoneStatus = document.getElementById("phoneStatus");

const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");

// SOUND FILES
const sounds = {
    eyes: new Audio("sounds/uth ja.mp3"),
    phone: new Audio("sounds/Tum ek .mp3"),
    face: new Audio("sounds/benen ki.mp3")
};

function playSound(type) {
    const sound = sounds[type];

    if (sound) {
        sound.pause();
        sound.currentTime = 0;

        sound.play().catch(error => {
            console.log("Sound error:", error);
        });
    }
}

let cameraStream = null;
let faceModel = null;
let phoneModel = null;

let running = false;
let faceDetectedBefore = false;
let faceMissingSince = null;
let eyesWereClosed = false;
let phoneWasDetected = false;

let lastEyeSound = 0;
let lastPhoneSound = 0;
let lastFaceSound = 0;

let lastFaceCheck = 0;
let lastPhoneCheck = 0;


// LOAD AI MODELS
async function loadAIModels() {

    faceStatus.textContent = "Loading AI...";
    eyeStatus.textContent = "Loading AI...";
    phoneStatus.textContent = "Loading AI...";

    // FACE AND EYE AI
    try {
        const vision = await import(
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14"
        );

        const fileset = await vision.FilesetResolver.forVisionTasks(
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
        );

        faceModel = await vision.FaceLandmarker.createFromOptions(
            fileset,
            {
                baseOptions: {
                    modelAssetPath:
                        "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
                    delegate: "CPU"
                },
                runningMode: "VIDEO",
                numFaces: 1,
                outputFaceBlendshapes: true
            }
        );

        faceStatus.textContent = "AI Ready";
        eyeStatus.textContent = "AI Ready";

    } catch (error) {
        console.error("Face AI error:", error);
        faceStatus.textContent = "AI Load Failed";
        eyeStatus.textContent = "AI Load Failed";
    }


    // PHONE AI - USING SCRIPT TAG LIBRARIES
    try {

        if (!window.tf || !window.cocoSsd) {
            throw new Error("TensorFlow.js or COCO-SSD library not loaded.");
        }

        await window.tf.ready();

        phoneModel = await window.cocoSsd.load();

        phoneStatus.textContent = "AI Ready";

    } catch (error) {

        console.error("Phone AI error:", error);

        alert("PHONE AI ERROR: " + error.message);

        phoneStatus.textContent = "AI Load Failed";
    }
}


// START CAMERA
async function startCamera() {

    if (running) return;

    try {

        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: "user",
                width: { ideal: 640 },
                height: { ideal: 480 }
            },
            audio: false
        });

        video.srcObject = cameraStream;
        await video.play();

        video.style.display = "block";
        placeholder.style.display = "none";

        cameraStatus.textContent = "ONLINE";
        cameraStatus.style.color = "#00ff88";

        running = true;

        faceDetectedBefore = false;
        faceMissingSince = null;
        eyesWereClosed = false;
        phoneWasDetected = false;

        faceStatus.textContent = "Scanning...";
        eyeStatus.textContent = "Scanning...";
        phoneStatus.textContent = "Scanning...";

        if (!faceModel || !phoneModel) {
            await loadAIModels();
        }

        if (running) {
            detectionLoop();
        }

    } catch (error) {

        console.error("Camera error:", error);

        cameraStatus.textContent = "CAMERA ERROR";

        alert("Camera চালু হচ্ছে না। Camera permission Allow করো।");
    }
}


// STOP CAMERA
function stopCamera() {

    running = false;

    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }

    video.srcObject = null;
    video.style.display = "none";
    placeholder.style.display = "flex";

    cameraStatus.textContent = "OFFLINE";
    cameraStatus.style.color = "#ff3333";

    faceStatus.textContent = "Waiting...";
    eyeStatus.textContent = "Waiting...";
    phoneStatus.textContent = "Waiting...";
}


// AI DETECTION LOOP
async function detectionLoop() {

    if (!running) return;

    const now = performance.now();

    try {

        // FACE AND EYE DETECTION
        if (faceModel && now - lastFaceCheck > 150) {

            lastFaceCheck = now;

            const result = faceModel.detectForVideo(video, now);

            const faces = result.faceLandmarks || [];

            if (faces.length > 0) {

                faceStatus.textContent = "Face Detected";

                faceDetectedBefore = true;
                faceMissingSince = null;

                // EYE BLINK DETECTION
                const categories =
                    result.faceBlendshapes?.[0]?.categories || [];

                const leftEye = categories.find(
                    item => item.categoryName === "eyeBlinkLeft"
                );

                const rightEye = categories.find(
                    item => item.categoryName === "eyeBlinkRight"
                );

                const leftScore = leftEye ? leftEye.score : 0;
                const rightScore = rightEye ? rightEye.score : 0;

                const eyesClosed =
                    leftScore > 0.65 && rightScore > 0.65;

                if (eyesClosed) {

                    eyeStatus.textContent = "Eyes Closed";

                    if (
                        !eyesWereClosed &&
                        Date.now() - lastEyeSound > 1200
                    ) {

                        playSound("eyes");
                        lastEyeSound = Date.now();
                    }

                } else {

                    eyeStatus.textContent = "Eyes Open";
                }

                eyesWereClosed = eyesClosed;

            } else {

                eyeStatus.textContent = "Face Not Visible";

                if (faceDetectedBefore) {

                    if (faceMissingSince === null) {
                        faceMissingSince = Date.now();
                    }

                    if (
                        Date.now() - faceMissingSince > 1000 &&
                        Date.now() - lastFaceSound > 2000
                    ) {

                        faceStatus.textContent = "Face Removed";

                        playSound("face");

                        lastFaceSound = Date.now();

                        faceDetectedBefore = false;
                        faceMissingSince = null;
                    }
                }
            }
        }


        // PHONE DETECTION
        if (phoneModel && now - lastPhoneCheck > 800) {

            lastPhoneCheck = now;

            const predictions = await phoneModel.detect(video);

            const phone = predictions.some(item =>
                item.class === "cell phone" &&
                item.score > 0.45
            );

            if (phone) {

                phoneStatus.textContent = "Phone Detected";

                if (
                    !phoneWasDetected &&
                    Date.now() - lastPhoneSound > 2000
                ) {

                    playSound("phone");

                    lastPhoneSound = Date.now();
                }

            } else {

                phoneStatus.textContent = "No Phone Detected";
            }

            phoneWasDetected = phone;
        }

    } catch (error) {

        console.error("Detection error:", error);
    }

    if (running) {
        setTimeout(detectionLoop, 100);
    }
}


// BUTTON EVENTS
startBtn.addEventListener("click", startCamera);
stopBtn.addEventListener("click", stopCamera);
