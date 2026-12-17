#package description :
 #1 : Production dependencies =>
1. express
Core dependency
Your backend framework. It receives HTTP requests and sends responses to your frontend.
Example: POST /api/chat receives a user's message and returns the chatbot response.
2. cors
Controls which frontend origins are allowed to make requests to your backend.
Example: allowing your React frontend at http://localhost:5173 to communicate with your backend at http://localhost:3000.
CORS is a browser security mechanism, not authentication.
3. dotenv
Loads environment variables from your .env file.
Example: storing the Ollama server URL, database configuration and API keys outside your source code.
4. zod
Validates incoming data and checks that it has the expected structure.
Example: ensuring a chat request contains a non-empty message rather than missing or invalid data.


#2 :Development dependencies =>

1. typescript
Adds static types to JavaScript. It helps catch mistakes before your code runs and makes a larger backend easier to maintain.
2. tsx
Runs TypeScript files directly during development and can restart the server when files change.
Example: npx tsx watch src/server.ts.
3. @types/node
Provides TypeScript definitions for Node.js APIs, such as process, file handling and environment variables.
4. @types/express
Provides TypeScript definitions for Express requests, responses, middleware and application objects.
5. @types/cors
Provides TypeScript definitions for the cors package so TypeScript understands its options and middleware.
6. vitest
Your testing framework. You'll use it to test chat services, API behavior, validation and error handling.
-------------------------------------------------------------------------------------------


package.json =>
------------
Manages the Node.js project: its name, dependencies, development scripts and other package metadata.
Example: npm run dev starts your development server using a script defined here.
tsconfig.json =>
-------------
Manages TypeScript compiler settings: type checking, module handling and source/build folders.
Example: npx tsc checks and compiles your TypeScript according to these settings.
