FROM node:22-alpine
RUN npm install -g @mcp-b/webmcp-local-relay@latest
ENV HOME=/data
VOLUME /data
EXPOSE 9333
CMD ["webmcp-local-relay", "--port", "9333", "--host", "0.0.0.0"]
