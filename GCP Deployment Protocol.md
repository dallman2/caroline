# **FIREBASE EDGE DEPLOYMENT PROTOCOL**

**Target:** Google Cloud Platform (Firebase Hosting CDN)

**Framework:** React SPA (Vite/Create React App)

This document outlines the strict sequence for deploying the Caroline parallax engine to the global edge network.

## **Phase 1: Local Environment Initialization**

Ensure the Firebase CLI toolchain is installed globally on your machine before beginning.

npm install \-g firebase-tools

1. **Authenticate:** Bind your local terminal to your Google Cloud identity.  
   firebase login

2. **Initialize:** Execute the setup wizard at the root of the Caroline repository.  
   firebase init hosting

## **Phase 2: Configuration Interrogation**

The CLI will prompt you for architectural decisions. Provide the following exact responses to ensure the Single Page Application (SPA) routing does not fracture:

* **Project Setup:** Select Use an existing project and select the GCP project designated for this application.  
* **Public Directory:** Enter dist (if compiling via Vite) or build (if compiling via CRA).  
* **Configure as a single-page app (rewrite all urls to /index.html)?** Enter Yes. *(Critical: Prevents 404 errors on direct depth-link navigations).*  
* **Set up automatic builds and deploys with GitHub?** Enter No. *(Manual verification is required before CI/CD automation is established).*

## **Phase 3: Architecture Verification**

The initialization generates a firebase.json file. Open it and verify the configuration matches this blueprint exactly. The rewrite rule is non-negotiable.

{  
  "hosting": {  
    "public": "dist",  
    "ignore": \[  
      "firebase.json",  
      "\*\*/.\*",  
      "\*\*/node\_modules/\*\*"  
    \],  
    "rewrites": \[  
      {  
        "source": "\*\*",  
        "destination": "/index.html"  
      }  
    \]  
  }  
}

## **Phase 4: The Ascent (Execution)**

Once the configuration is locked, execute the build pipeline and push the assets to the edge network.

1. **Compile the Engine:** Generate the static production assets.  
   npm run build

2. **Deploy to the Edge:** Push the payload to Google's CDN.  
   firebase deploy \--only hosting

*Upon successful execution, the terminal will return a live web.app URL. The deployment is complete.*