// --- ELEMEN DOM ---
const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const translationText = document.getElementById('translation-text');
const confidenceText = document.getElementById('confidence-score');
const loadingIndicator = document.getElementById('loading');

// Tombol
const startCameraBtn = document.getElementById('start-camera');
const startTranslateBtn = document.getElementById('start-translate');
const stopTranslateBtn = document.getElementById('stop-translate');
const speakBtn = document.getElementById('speak');
const modeInputs = document.querySelectorAll('input[name="mode"]');

// Variabel Status
let stream = null;
let isTranslating = false; // Kunci utama: Hanya kirim data jika ini True
let currentMode = 'huruf';
let chartInstance = null;

// --- CHART.JS SETUP ---
const ctx = document.getElementById('accuracyChart').getContext('2d');
chartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
        labels: ['Confidence'],
        datasets: [{
            label: 'Tingkat Akurasi (%)',
            data: [0],
            backgroundColor: ['rgba(102, 126, 234, 0.6)'],
            borderColor: ['rgba(102, 126, 234, 1)'],
            borderWidth: 1
        }]
    },
    options: {
        responsive: true,
        scales: {
            y: { beginAtZero: true, max: 100 }
        },
        animation: { duration: 0 } // Matikan animasi biar responsif cepat
    }
});

// --- FUNGSI KAMERA ---
startCameraBtn.addEventListener('click', async () => {
    try {
        stream = await navigator.mediaDevices.getUserMedia({ 
            video: { facingMode: 'user', width: 640, height: 480 }, 
            audio: false 
        });
        video.srcObject = stream;
        
        // UI Update
        startCameraBtn.style.display = 'none';
        startTranslateBtn.disabled = false; // Enable tombol translate
    } catch (err) {
        alert("Gagal akses kamera: " + err.message);
    }
});

// --- LOGIKA TOMBOL TRANSLATE ---
startTranslateBtn.addEventListener('click', () => {
    isTranslating = true;
    startTranslateBtn.style.display = 'none';
    stopTranslateBtn.style.display = 'inline-flex';
    loadingIndicator.style.display = 'block';
    
    // Matikan pilihan mode saat sedang berjalan biar gak error
    modeInputs.forEach(input => input.disabled = true);
    
    processVideoLoop(); // Mulai Loop
});

stopTranslateBtn.addEventListener('click', () => {
    isTranslating = false;
    startTranslateBtn.style.display = 'inline-flex';
    stopTranslateBtn.style.display = 'none';
    loadingIndicator.style.display = 'none';
    
    // Hidupkan kembali pilihan mode
    modeInputs.forEach(input => input.disabled = false);
    
    translationText.textContent = "...";
    updateChart(0);
});

// Update Mode saat User Klik Radio Button
modeInputs.forEach(input => {
    input.addEventListener('change', (e) => {
        currentMode = e.target.value;
        console.log("Mode berubah ke:", currentMode);
    });
});

// --- FUNGSI PROSES VIDEO (LOOP) ---
async function processVideoLoop() {
    if (!isTranslating) return; // Stop jika tombol stop ditekan

    if (video.readyState === video.HAVE_ENOUGH_DATA) {
        // 1. Gambar frame ke canvas
        const context = canvas.getContext('2d');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        context.drawImage(video, 0, 0, canvas.width, canvas.height);

        // 2. Konversi ke Base64
        const imageData = canvas.toDataURL('image/jpeg', 0.5); // Kompresi 0.5 biar cepat

        try {
            // 3. Kirim ke Backend Flask
            const response = await fetch('/predict', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    image: imageData,
                    mode: currentMode // Kirim mode yang dipilih user
                })
            });

            const result = await response.json();

            if (result.status === 'success') {
                // Update UI
                translationText.textContent = result.translation;
                confidenceText.textContent = result.confidence.toFixed(1) + "%";
                updateChart(result.confidence);
            }
        } catch (err) {
            console.error("Error backend:", err);
        }
    }

    // Loop lagi secepat mungkin (atau kasih delay dikit biar gak berat)
    if (isTranslating) {
        setTimeout(processVideoLoop, 200); // Delay 200ms (~5 FPS) biar laptop gak panas
    }
}

// --- FUNGSI UPDATE CHART ---
function updateChart(confidence) {
    chartInstance.data.datasets[0].data[0] = confidence;
    // Ubah warna bar jika akurasi tinggi/rendah
    if(confidence > 80) {
        chartInstance.data.datasets[0].backgroundColor = 'rgba(46, 204, 113, 0.6)'; // Hijau
    } else {
        chartInstance.data.datasets[0].backgroundColor = 'rgba(102, 126, 234, 0.6)'; // Biru
    }
    chartInstance.update();
}

// --- FUNGSI TEXT TO SPEECH INDONESIA ---
speakBtn.addEventListener('click', () => {
    const text = translationText.textContent;
    if (!text || text === "...") return;

    // Batalkan suara sebelumnya jika ada
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'id-ID'; // Kode Bahasa Indonesia
    utterance.rate = 0.9; // Kecepatan normal

    // Cari suara spesifik (Google Bahasa Indonesia biasanya lebih bagus)
    const voices = window.speechSynthesis.getVoices();
    const indoVoice = voices.find(voice => voice.lang === 'id-ID' && voice.name.includes('Google'));
    
    if (indoVoice) {
        utterance.voice = indoVoice;
    }

    window.speechSynthesis.speak(utterance);
});

// Load voices saat browser siap (Chrome butuh ini)
window.speechSynthesis.onvoiceschanged = () => {
    window.speechSynthesis.getVoices();
};