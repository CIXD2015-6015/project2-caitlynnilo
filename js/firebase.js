import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyCwPqI2vCjzONbsTxlR7-YDbW_fGlfux2Q",
  authDomain: "disco-cixd2015-final-project.firebaseapp.com",
  projectId: "disco-cixd2015-final-project",
  storageBucket: "disco-cixd2015-final-project.firebasestorage.app",
  messagingSenderId: "995223267492",
  appId: "1:995223267492:web:793a8b84cd643973edde31",
  measurementId: "G-R20PC1EQT7"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);