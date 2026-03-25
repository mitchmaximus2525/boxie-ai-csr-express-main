#!/bin/sh
echo "Installing dependencies..."
npm install --omit=dev
echo "Starting server..."
node dist/index.js
