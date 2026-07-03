from flask import Flask, render_template, request, jsonify
import base64
import cv2
import numpy as np
import tensorflow as tf
import mediapipe as mp
import json
import os

app = Flask(__name__)

# --- KONFIGURASI & LOAD MODEL ---
print("[INFO] Loading Models...")
try:
    # Pastikan file model dan json ada di folder yang sama
    model_huruf = tf.keras.models.load_model(r'models\model_huruf.h5')
    model_kata = tf.keras.models.load_model(r'models\model_kata.h5')
    
    with open(r'labels\labels_huruf.json', 'r') as f:
        labels_huruf = json.load(f)

    with open(r'labels\labels_kata.json', 'r') as f:
        labels_kata = json.load(f)
        
    print("[INFO] Model berhasil dimuat!")
except Exception as e:
    print(f"[ERROR] Gagal memuat model: {e}")
    # Dummy data biar web tetap jalan walau model belum ada (untuk testing UI)
    labels_huruf = ['A', 'B', 'C']
    labels_kata = ['Halo', 'Saya', 'Kamu']
    model_huruf = None
    model_kata = None

# Init MediaPipe
mp_hands = mp.solutions.hands
hands = mp_hands.Hands(static_image_mode=False, max_num_hands=1, min_detection_confidence=0.5)

# Buffer untuk LSTM (Kata)
sequence_buffer = [] 
MAX_SEQ_LENGTH = 100 # Samakan dengan training Taqqy

def extract_landmarks(image_bgr):
    image_rgb = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2RGB)
    results = hands.process(image_rgb)
    if results.multi_hand_landmarks:
        # Ambil tangan pertama
        landmarks = results.multi_hand_landmarks[0].landmark
        # Flatten (x, y, z)
        lh = np.array([[res.x, res.y, res.z] for res in landmarks]).flatten()
        return lh
    else:
        return np.zeros(21*3)

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/predict', methods=['POST'])
def predict():
    global sequence_buffer
    
    data = request.json
    image_data = data.get('image')
    mode = data.get('mode', 'huruf') # 'huruf' atau 'kata'
    
    if not image_data:
        return jsonify({'error': 'No image'}), 400

    # Decode Gambar
    encoded_data = image_data.split(',')[1]
    nparr = np.frombuffer(base64.b64decode(encoded_data), np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    
    # Ekstraksi Fitur
    keypoints = extract_landmarks(img)
    
    result_text = ""
    confidence = 0.0
    
    if model_huruf is None or model_kata is None:
        return jsonify({'status': 'success', 'translation': 'Model Belum Load', 'confidence': 0})

    if mode == 'huruf':
        # Reset buffer kata jika pindah mode
        sequence_buffer = []
        
        # Prediksi Huruf (Input: 1 frame shape (1, 63))
        input_data = np.expand_dims(keypoints, axis=0)
        prediction = model_huruf.predict(input_data, verbose=0)
        idx = np.argmax(prediction)
        
        result_text = labels_huruf[idx]
        confidence = float(np.max(prediction)) * 100

    elif mode == 'kata':
        # Kumpulkan frame untuk LSTM
        sequence_buffer.append(keypoints)
        
        # Jaga panjang buffer (Sliding Window)
        sequence_buffer = sequence_buffer[-MAX_SEQ_LENGTH:]
        
        if len(sequence_buffer) == MAX_SEQ_LENGTH:
            # Prediksi Kata (Input: 1 sequence shape (1, 100, 63))
            input_data = np.expand_dims(sequence_buffer, axis=0)
            prediction = model_kata.predict(input_data, verbose=0)
            idx = np.argmax(prediction)
            
            result_text = labels_kata[idx]
            confidence = float(np.max(prediction)) * 100
        else:
            result_text = "Merekam..."
            confidence = 0.0

    return jsonify({
        'status': 'success',
        'translation': result_text,
        'confidence': confidence
    })

if __name__ == '__main__':
    app.run(debug=True)