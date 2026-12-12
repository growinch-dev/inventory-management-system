# GrowInch Inventory - AWS Deployment Guide

This guide walks you through deploying the GrowInch Inventory System to AWS, from creating an account to accessing your app via URL.

## Overview

We'll deploy:
- **Backend + Frontend**: Single Docker container on EC2
- **Database**: AWS RDS PostgreSQL (managed, reliable)

**Estimated Cost**: ~$30-50/month for a small setup (t3.small EC2 + db.t3.micro RDS)

---

## Part 1: Create AWS Account

### Step 1.1: Sign Up for AWS

1. Go to [https://aws.amazon.com](https://aws.amazon.com)
2. Click **"Create an AWS Account"** (top right)
3. Enter your email and choose an account name
4. Enter your payment information (credit/debit card required)
   - AWS has a **Free Tier** for 12 months (some services are free)
5. Choose the **Basic (Free)** support plan
6. Complete phone verification
7. Sign in to the **AWS Console**

### Step 1.2: Secure Your Account

1. In the AWS Console, search for **"IAM"**
2. Click **"Users"** → **"Add users"**
3. Create an admin user (don't use root account for daily work):
   - Username: `admin`
   - Check "Provide user access to the AWS Management Console"
   - Select "I want to create an IAM user"
   - Set a password
4. Click **"Attach policies directly"**
5. Search and select **"AdministratorAccess"**
6. Create user and save the sign-in URL

---

## Part 2: Set Up the Database (RDS PostgreSQL)

### Step 2.1: Create RDS Instance

1. In AWS Console, search for **"RDS"**
2. Click **"Create database"**
3. Choose:
   - **Engine**: PostgreSQL
   - **Version**: PostgreSQL 15 or 16
   - **Templates**: Free tier (or Production for real use)
4. Settings:
   - **DB instance identifier**: `growinch-db`
   - **Master username**: `growinch`
   - **Master password**: Choose a strong password (save it!)
5. Instance configuration:
   - **DB instance class**: `db.t3.micro` (free tier) or `db.t3.small`
6. Storage:
   - **Allocated storage**: 20 GB
   - Enable storage autoscaling: Yes
7. Connectivity:
   - **VPC**: Default VPC
   - **Public access**: Yes (we'll secure with security groups)
   - **VPC security group**: Create new → name it `growinch-db-sg`
8. Database authentication: Password authentication
9. Additional configuration:
   - **Initial database name**: `growinch`
10. Click **"Create database"**

⏳ Wait 5-10 minutes for the database to be created.

### Step 2.2: Note Your Database Endpoint

1. Click on your database `growinch-db`
2. Find **"Endpoint"** under Connectivity & security
3. It looks like: `growinch-db.abc123xyz.us-east-1.rds.amazonaws.com`
4. Save this - you'll need it later

---

## Part 3: Set Up the Server (EC2)

### Step 3.1: Launch EC2 Instance

1. In AWS Console, search for **"EC2"**
2. Click **"Launch instance"**
3. Configure:
   - **Name**: `growinch-server`
   - **AMI**: Amazon Linux 2023 (free tier eligible)
   - **Instance type**: `t3.small` (or `t2.micro` for free tier)
   - **Key pair**: Create new → name it `growinch-key` → Download the `.pem` file (keep it safe!)
4. Network settings:
   - Click **"Edit"**
   - **Auto-assign public IP**: Enable
   - **Security group**: Create new security group
   - Security group name: `growinch-server-sg`
   - Add these rules:
     | Type | Port | Source |
     |------|------|--------|
     | SSH | 22 | My IP |
     | HTTP | 80 | Anywhere (0.0.0.0/0) |
     | HTTPS | 443 | Anywhere (0.0.0.0/0) |
     | Custom TCP | 5001 | Anywhere (0.0.0.0/0) |
5. Storage: 20 GB (default is fine)
6. Click **"Launch instance"**

### Step 3.2: Configure Database Security Group

Allow EC2 to connect to RDS:

1. Go to **EC2** → **Security Groups**
2. Find `growinch-db-sg` (the RDS security group)
3. Click **"Edit inbound rules"**
4. Add rule:
   - Type: PostgreSQL
   - Port: 5432
   - Source: Select `growinch-server-sg` (the EC2 security group)
5. Save rules

---

## Part 4: Deploy the Application

### Step 4.1: Connect to EC2

**On Mac/Linux:**
```bash
# Set permissions for key file
chmod 400 ~/Downloads/growinch-key.pem

# Connect to EC2 (replace with your EC2 public IP)
ssh -i ~/Downloads/growinch-key.pem ec2-user@YOUR_EC2_PUBLIC_IP
```

**On Windows (using PowerShell or Git Bash):**
```bash
ssh -i C:\Users\YourName\Downloads\growinch-key.pem ec2-user@YOUR_EC2_PUBLIC_IP
```

💡 **Find your EC2 Public IP**: Go to EC2 → Instances → Click your instance → Copy "Public IPv4 address"

### Step 4.2: Install Docker on EC2

Run these commands on the EC2 instance:

```bash
# Update system
sudo yum update -y

# Install Docker
sudo yum install -y docker

# Start Docker
sudo systemctl start docker
sudo systemctl enable docker

# Add your user to docker group
sudo usermod -aG docker ec2-user

# Install Docker Compose
sudo mkdir -p /usr/local/lib/docker/cli-plugins
sudo curl -SL https://github.com/docker/compose/releases/latest/download/docker-compose-linux-x86_64 -o /usr/local/lib/docker/cli-plugins/docker-compose
sudo chmod +x /usr/local/lib/docker/cli-plugins/docker-compose

# Install Git
sudo yum install -y git

# Log out and back in for docker group to take effect
exit
```

### Step 4.3: Connect Again and Deploy

```bash
# Connect again
ssh -i ~/Downloads/growinch-key.pem ec2-user@YOUR_EC2_PUBLIC_IP

# Clone your repository (or upload your code)
git clone https://github.com/YOUR_USERNAME/inventory-system.git
cd inventory-system

# Create environment file
nano .env
```

### Step 4.4: Configure Environment Variables

Paste this into the `.env` file (press `Ctrl+X`, `Y`, `Enter` to save):

```env
# Database - Replace with YOUR RDS endpoint and password
DATABASE_URL=postgres://growinch:YOUR_RDS_PASSWORD@YOUR_RDS_ENDPOINT:5432/growinch

# Security - Generate a random secret
JWT_SECRET=paste_your_64_character_random_string_here
JWT_EXPIRE=7d

# App Settings
NODE_ENV=production
SERVE_CLIENT=true
PORT=5001

# Your domain or EC2 IP
PUBLIC_APP_URL=http://YOUR_EC2_PUBLIC_IP:5001

# Super Admin (for initial setup)
SUPERADMIN_EMAIL=admin@yourcompany.com
SUPERADMIN_PASSWORD=YourSecurePassword123!

# Licensing (set to false for self-hosted)
LICENSE_REQUIRED=false
DEFAULT_PLAN=enterprise
```

**Generate JWT_SECRET:**
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Step 4.5: Build and Start the Application

```bash
# Build the Docker image (takes 2-5 minutes)
docker build -t growinch-inventory .

# Run the application
docker run -d \
  --name growinch-app \
  --restart unless-stopped \
  -p 5001:5001 \
  --env-file .env \
  growinch-inventory

# Check if it's running
docker ps

# View logs
docker logs growinch-app
```

### Step 4.6: Create Super Admin Account

```bash
docker exec growinch-app node src/seeds/seedSuperAdmin.js
```

---

## Part 5: Access Your Application

### Step 5.1: Test the Application

Open in your browser:
```
http://YOUR_EC2_PUBLIC_IP:5001
```

Login with:
- Email: (the SUPERADMIN_EMAIL you set)
- Password: (the SUPERADMIN_PASSWORD you set)

### Step 5.2: Set Up a Domain (Optional but Recommended)

1. **Buy a domain** from Route 53 or any registrar (GoDaddy, Namecheap, etc.)

2. **Point domain to EC2**:
   - Go to Route 53 → Hosted zones
   - Click your domain
   - Create record:
     - Record type: A
     - Value: Your EC2 Public IP
   - Create another record:
     - Record name: www
     - Record type: A
     - Value: Your EC2 Public IP

3. **Wait 5-15 minutes** for DNS to propagate

4. **Update your .env**:
   ```
   PUBLIC_APP_URL=http://yourdomain.com:5001
   ```

5. Restart the app:
   ```bash
   docker restart growinch-app
   ```

---

## Part 6: Enable HTTPS (SSL Certificate)

### Option A: Using Nginx + Let's Encrypt (Free SSL)

```bash
# Install Nginx
sudo yum install -y nginx

# Install Certbot
sudo yum install -y certbot python3-certbot-nginx

# Get SSL certificate (replace with your domain)
sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com

# Configure Nginx to proxy to your app
sudo nano /etc/nginx/conf.d/growinch.conf
```

Paste this:
```nginx
server {
    listen 80;
    server_name yourdomain.com www.yourdomain.com;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl;
    server_name yourdomain.com www.yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/yourdomain.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:5001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        client_max_body_size 20M;
    }
}
```

```bash
# Start Nginx
sudo systemctl start nginx
sudo systemctl enable nginx

# Test configuration
sudo nginx -t

# Reload Nginx
sudo systemctl reload nginx
```

Now access: `https://yourdomain.com`

---

## Part 7: Maintenance Commands

### View Logs
```bash
docker logs growinch-app
docker logs -f growinch-app  # Follow logs in real-time
```

### Restart Application
```bash
docker restart growinch-app
```

### Update Application
```bash
cd inventory-system
git pull
docker build -t growinch-inventory .
docker stop growinch-app
docker rm growinch-app
docker run -d \
  --name growinch-app \
  --restart unless-stopped \
  -p 5001:5001 \
  --env-file .env \
  growinch-inventory
```

### Backup Database
```bash
# Using pg_dump (run from your local machine or EC2)
pg_dump -h YOUR_RDS_ENDPOINT -U growinch -d growinch > backup_$(date +%Y%m%d).sql
```

### Stop Application
```bash
docker stop growinch-app
```

---

## Troubleshooting

### Can't connect to EC2?
- Check Security Group allows SSH (port 22) from your IP
- Make sure you're using the correct key file
- Verify EC2 instance is running

### App not loading?
- Check if container is running: `docker ps`
- View logs: `docker logs growinch-app`
- Verify port 5001 is open in Security Group

### Database connection error?
- Verify RDS endpoint is correct in .env
- Check RDS Security Group allows PostgreSQL (5432) from EC2 Security Group
- Make sure RDS instance is "Available"

### "Permission denied" errors?
- Run commands with `sudo`
- Make sure you logged out/in after adding user to docker group

---

## Cost Optimization Tips

1. **Use Reserved Instances** for EC2 (save up to 72%)
2. **Stop EC2** when not in use (you're only charged for storage)
3. **Use t3.micro** for testing (free tier eligible)
4. **Enable RDS storage autoscaling** to avoid over-provisioning

---

## Security Best Practices

1. ✅ Use strong passwords for database and admin accounts
2. ✅ Keep EC2 and Docker updated: `sudo yum update -y`
3. ✅ Restrict SSH access to your IP only
4. ✅ Enable HTTPS with SSL certificate
5. ✅ Backup your database regularly
6. ✅ Don't commit `.env` files to Git
7. ✅ Use IAM users, not root account

---

## Quick Reference

| Resource | Value |
|----------|-------|
| EC2 Instance | `growinch-server` |
| RDS Database | `growinch-db` |
| Database Name | `growinch` |
| Database User | `growinch` |
| App Port | `5001` |
| Docker Image | `growinch-inventory` |
| Container Name | `growinch-app` |

---

## Need Help?

- AWS Documentation: https://docs.aws.amazon.com
- Docker Documentation: https://docs.docker.com
- PostgreSQL Documentation: https://www.postgresql.org/docs

