// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyCwPqI2vCjzONbsTxlR7-YDbW_fGlfux2Q",
  authDomain: "disco-cixd2015-final-project.firebaseapp.com",
  projectId: "disco-cixd2015-final-project",
  storageBucket: "disco-cixd2015-final-project.firebasestorage.app",
  messagingSenderId: "995223267492",
  appId: "1:995223267492:web:793a8b84cd643973edde31",
  measurementId: "G-R20PC1EQT7"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);