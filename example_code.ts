// import OpenAI from 'openai';

// const client = new OpenAI({
//   apiKey: 'BASETEN_API_KEY',
//   baseURL: 'https://inference.baseten.co/v1',
// });

// const response = await client.chat.completions.create({
//   "model": "openai/gpt-oss-120b",
//   "messages": [
//     {
//       "role": "user",
//       "content": "Implement Hello World in Python"
//     }
//   ],
//   "stream": true,
//   "stream_options": {
//     "include_usage": true,
//     "continuous_usage_stats": true
//   },
//   "top_p": 1,
//   "max_tokens": 1000,
//   "temperature": 1,
//   "presence_penalty": 0,
//   "frequency_penalty": 0
// });

// for await (const event of response) {
//   process.stdout.write(event.choices[0].delta.content);
// }