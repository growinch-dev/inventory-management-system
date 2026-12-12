#!/bin/bash
# ============================================================================
# GrowInch Inventory - AWS EC2 Deployment Script
# Run this script ON the EC2 instance after SSH-ing into it
# ============================================================================

set -e  # Exit on any error

echo "=========================================="
echo "  GrowInch Inventory - AWS EC2 Setup"
echo "=========================================="

# Check if running as root or with sudo
if [ "$EUID" -ne 0 ]; then
  echo "Please run with sudo: sudo bash deploy-aws-ec2.sh"
  exit 1
fi

# Update system
echo ""
echo "Step 1: Updating system packages..."
yum update -y || apt-get update -y

# Install Docker
echo ""
echo "Step 2: Installing Docker..."
if command -v docker &> /dev/null; then
  echo "Docker already installed"
else
  # Amazon Linux 2023 / Amazon Linux 2
  if [ -f /etc/system-release ]; then
    yum install -y docker
  else
    # Ubuntu/Debian
    apt-get install -y docker.io
  fi
fi

# Start Docker
systemctl start docker
systemctl enable docker

# Install Docker Compose
echo ""
echo "Step 3: Installing Docker Compose..."
if command -v docker-compose &> /dev/null || docker compose version &> /dev/null; then
  echo "Docker Compose already installed"
else
  # Install Docker Compose plugin
  mkdir -p /usr/local/lib/docker/cli-plugins
  curl -SL https://github.com/docker/compose/releases/latest/download/docker-compose-linux-x86_64 -o /usr/local/lib/docker/cli-plugins/docker-compose
  chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
fi

# Add ec2-user to docker group
usermod -aG docker ec2-user 2>/dev/null || usermod -aG docker ubuntu 2>/dev/null || true

# Install Git
echo ""
echo "Step 4: Installing Git..."
yum install -y git || apt-get install -y git

echo ""
echo "=========================================="
echo "  Setup Complete!"
echo "=========================================="
echo ""
echo "Next steps:"
echo "1. Log out and log back in (for docker group to take effect)"
echo "2. Clone your repository:"
echo "   git clone <your-repo-url> inventory-system"
echo "3. cd inventory-system"
echo "4. Create .env file with your settings (see .env.example)"
echo "5. Run: docker compose up -d"
echo "6. Create super admin: docker compose exec app node src/seeds/seedSuperAdmin.js"
echo ""
echo "Your app will be available at: http://<your-ec2-public-ip>:5001"
echo ""
